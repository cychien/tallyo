import { PAGEVIEW_EVENT } from "../../ingest/index.js";
import { DIMENSIONS, type DimensionName, type RollupDimension } from "../catalog.js";
import type { FineDaysSegment, LocalSegment, RollupVisits } from "../plan.js";
import type { FilterGroup, ResolvedQuery } from "../resolve.js";
import { and, groupPredicate } from "./predicates.js";
import { canonicalSession, join, p, raw, SITE_PARAM, type Sql, sql, sessionsOf, visitorsOf } from "./sql.js";

/**
 * The visit side of a trend or ranking read from the visit rollups (migration 0015), in exactly the
 * columns today's visit side has, so the conversion side, the final metrics and the result shaping
 * are the same whichever path answered: `bucket` ('' for the range total) or `value`, then
 * `visitors`, `sessions`, `pageviews`.
 *
 * Rows of the plan's local segments come from rollup rows, rows of its fine segments from
 * session_hours or events_v2, both as (key, visitor set, session set, pageviews); the sets are unioned
 * per key and counted once at the top, after aliases, pending merges and tombstones.
 */
export interface RollupShape {
  readonly kind: "trend" | "ranking";
  readonly interval?: "day" | "week" | "month" | undefined;
  readonly sort?: string | undefined;
  readonly order?: "asc" | "desc" | undefined;
  readonly limit?: number | undefined;
}

export function rollupVisitSide(query: ResolvedQuery, plan: RollupVisits, shape: RollupShape): Sql {
  const local = plan.segments.filter((segment): segment is LocalSegment => segment.kind !== "fine_days");
  const fine = plan.segments.filter((segment): segment is FineDaysSegment => segment.kind === "fine_days");
  const parts = [
    ...(local.length > 0 ? [sliceRows(plan, local, shape)] : []),
    ...fine.map((segment) => fineRows(plan, segment, shape)),
    ...(plan.geoContainment ? [geoContainment(query, plan, shape)] : []),
  ];
  const rows = join(parts, "\nUNION ALL\n");
  const counted = sql`${visitorsOf(raw("groupBitmapMergeState(visitors)"))} AS visitors, ${sessionsOf(raw("groupBitmapMergeState(sessions)"))} AS sessions, sum(pageviews) AS pageviews`;
  if (shape.kind === "trend") {
    return sql`SELECT k AS bucket, ${counted} FROM (${rows}) GROUP BY GROUPING SETS ((k), ())`;
  }
  if (plan.decode !== "shown_rows") return sql`SELECT k AS value, ${counted} FROM (${rows}) GROUP BY k`;
  // Wide dimensions ranked by pageviews: every value's pageviews, sets decoded for the shown values only.
  const additive = sql`SELECT k, sum(pageviews) AS pageviews FROM (${join(parts.map((part) => withoutSets(part)), "\nUNION ALL\n")}) GROUP BY k`;
  const shown = sql`SELECT k FROM (${additive}) ORDER BY pageviews ${raw(shape.order === "asc" ? "ASC" : "DESC")}, k ASC LIMIT ${p.uint32(shape.limit! + 1)}`;
  const decoded = sql`SELECT k, ${visitorsOf(raw("groupBitmapMergeState(visitors)"))} AS visitors, ${sessionsOf(raw("groupBitmapMergeState(sessions)"))} AS sessions
FROM (${join(
    parts.map((part) => sql`SELECT * FROM (${part}) WHERE k IN (${shown})`),
    "\nUNION ALL\n",
  )}) GROUP BY k`;
  return sql`SELECT a.k AS value, d.visitors AS visitors, d.sessions AS sessions, a.pageviews AS pageviews
FROM (${additive}) AS a LEFT JOIN (${decoded}) AS d ON d.k = a.k`;
}

/** The same part with its sets left out, so ranking every value by pageviews reads no bitmap. */
function withoutSets(part: Sql): Sql {
  return sql`SELECT k, pageviews FROM (${part})`;
}

/** The value of the slice as text on a session_hours or events_v2 row ('' for `total`). */
function sliceValue(slice: RollupDimension, alias = "e"): Sql {
  if (slice === "total") return raw("''");
  return raw(`toString(${alias}.${DIMENSIONS[slice].column})`);
}

/** A local day as the key of a series bucket: itself, its Monday or its month. */
function bucketKey(day: Sql, interval: RollupShape["interval"]): Sql {
  if (interval === "day") return sql`toString(${day})`;
  if (interval === "week") return sql`toString(toMonday(${day}))`;
  return sql`toString(toStartOfMonth(${day}))`;
}

const LOCAL_DAY = (time: string) =>
  `toDate(toDateTime(${time}, 'UTC') + toIntervalSecond(dictGetOrDefault('site_calendar_dict', 'offset_s', toUInt64({site_id:UInt32}), toDateTime(${time}, 'UTC'), toInt32(0))), 'UTC')`;

/**
 * Rows of local segments from the rollups: `dim = slice`, the trusted builds, the segment's own
 * generation, and either the one-dimension rows filtered on their value or a pair's rows filtered on
 * the pair value. A pair group of several values unions its fvalues: visitors by set union (a person
 * under two channels counts once), pageviews by sum (a row has one channel and one country).
 */
function sliceRows(plan: RollupVisits, segments: readonly LocalSegment[], shape: RollupShape): Sql {
  const buckets = join(
    segments.map((segment) =>
      segment.kind === "local_month"
        ? sql`(r.tz_gen = ${p.uint32(segment.calendar.gen)} AND r.tier = 'month' AND r.bucket = toDate(${p.string(segment.month)}))`
        : sql`(r.tz_gen = ${p.uint32(segment.calendar.gen)} AND r.tier = 'day' AND r.bucket BETWEEN toDate(${p.string(segment.from)}) AND toDate(${p.string(segment.to)}))`,
    ),
    " OR ",
  );
  const filter = plan.pair
    ? and([sql`r.fdim = ${p.string(plan.pair.filter)}`, groupPredicate(plan.pair.values, raw("r.fvalue"))])
    : and([raw("r.fdim = ''"), plan.values ? groupPredicate(plan.values, raw("r.value")) : undefined]);
  const k = shape.kind === "trend" ? bucketKey(raw("r.bucket"), shape.interval) : raw("r.value");
  return sql`SELECT ${k} AS k, r.visitors AS visitors, r.sessions AS sessions, r.pageviews AS pageviews
FROM site_visit_rollups(site_id = ${SITE_PARAM}) AS r
WHERE r.dim = ${p.string(plan.slice)} AND r.build IN (0, ${p.uint32(plan.build)}) AND ${filter} AND (${buckets})`;
}

/**
 * The same columns for a fine day run: session_hours for session-level and geo values and `total`
 * where local midnights are whole UTC hours, events_v2 for page, event and hostname (and every slice
 * in a 30- or 45-minute timezone). A pair's group is a row predicate there; a geo group stays
 * row-level, and `geoContainment` adds back the rest of the selected sessions.
 */
function fineRows(plan: RollupVisits, segment: FineDaysSegment, shape: RollupShape): Sql {
  const filters = [plan.values, plan.pair?.values].filter((group): group is FilterGroup => group !== undefined);
  const predicates = filters.map((group) => groupPredicate(group, raw(`toString(e.${DIMENSIONS[group.dimension.key as DimensionName].column})`)));
  const value = sliceValue(plan.slice);
  if (segment.source === "session_hours") {
    const k = shape.kind === "trend" ? bucketKey(raw(LOCAL_DAY("e.hour")), shape.interval) : value;
    return sql`SELECT ${k} AS k, groupBitmapStateIf(e.visitor_no, e.visitor_no != 0) AS visitors, groupBitmapStateIf(e.session_no, e.session_no != 0) AS sessions, sum(e.pageviews) AS pageviews
FROM site_session_hours(site_id = ${SITE_PARAM}) AS e
WHERE e.hour >= ${p.instant(segment.start)} AND e.hour < ${p.instant(segment.end)}${predicates.length > 0 ? sql` AND ${and(predicates)}` : raw("")}
GROUP BY k`;
  }
  const page = plan.slice === "page";
  const k = shape.kind === "trend" ? bucketKey(raw(LOCAL_DAY("e.timestamp")), shape.interval) : value;
  return sql`SELECT ${k} AS k, groupBitmapState(e.visitor_no) AS visitors, groupBitmapState(e.session_no) AS sessions, countIf(e.event = ${p.string(PAGEVIEW_EVENT)}) AS pageviews
FROM site_events_v2(site_id = ${SITE_PARAM}) AS e
WHERE ${and([
    page ? sql`e.event = ${p.string(PAGEVIEW_EVENT)}` : undefined,
    sql`e.timestamp >= ${p.instant(segment.start)} AND e.timestamp < ${p.instant(segment.end)}`,
    ...predicates,
  ])}
GROUP BY k`;
}

/**
 * Containment for a geo filter (D41): S = the sessions with a row passing the group anywhere in the
 * window, from the group dimension's own slice; the rows of geo-mixed sessions in S that do not pass
 * are the only difference between containment and the row-level slice, so they are added back per
 * key. Over the whole window their sets add nothing; a bucket, or another value of a ranking, gains
 * them, as the oracle counts a session's every row once one of its rows matches.
 */
function geoContainment(query: ResolvedQuery, plan: RollupVisits, shape: RollupShape): Sql {
  const group = plan.geoContainment!;
  const geo = group.dimension.key as DimensionName;
  const ownPlan: RollupVisits = { ...plan, slice: geo, values: group, pair: undefined, geoContainment: undefined, decode: undefined };
  const segments = plan.segments;
  const sessionsOfGeo = join(
    [
      ...(segments.some((segment) => segment.kind !== "fine_days")
        ? [sliceRows(ownPlan, segments.filter((segment): segment is LocalSegment => segment.kind !== "fine_days"), { kind: "ranking" })]
        : []),
      ...segments.filter((segment): segment is FineDaysSegment => segment.kind === "fine_days").map((segment) => fineRows(ownPlan, segment, { kind: "ranking" })),
    ],
    "\nUNION ALL\n",
  );
  const selected = sql`(SELECT bitmapTransform(groupBitmapMergeState(sessions), session_alias_from, session_alias_to) FROM (${sessionsOfGeo}))`;
  const passes = groupPredicate(group, raw(`toString(m.${DIMENSIONS[geo].column})`));
  const page = plan.slice === "page";
  const k =
    shape.kind === "trend"
      ? bucketKey(raw(LOCAL_DAY("m.timestamp")), shape.interval)
      : plan.slice === "total"
        ? raw("''")
        : raw(`toString(m.${DIMENSIONS[plan.slice as DimensionName].column})`);
  return sql`SELECT ${k} AS k, groupBitmapState(m.visitor_no) AS visitors, groupBitmapState(m.session_no) AS sessions, countIf(m.event = ${p.string(PAGEVIEW_EVENT)}) AS pageviews
FROM site_geo_mixed_rows(site_id = ${SITE_PARAM}) AS m
WHERE ${and([
    page ? sql`m.event = ${p.string(PAGEVIEW_EVENT)}` : undefined,
    sql`m.timestamp >= ${p.instant(query.window.start)} AND m.timestamp < ${p.instant(query.window.end)}`,
    sql`NOT ${passes}`,
    sql`bitmapContains(${selected}, ${canonicalSession(raw("m.session_no"))})`,
  ])}
GROUP BY k`;
}
