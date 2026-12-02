import { PAGEVIEW_EVENT } from "../../ingest/index.js";
import { type ColumnDimensionName, CONTINUED_SLICE, DIMENSIONS, type RollupDimension } from "../catalog.js";
import type { FineDaysSegment, LocalSegment, RollupVisits } from "../plan.js";
import type { FilterGroup, ResolvedQuery } from "../resolve.js";
import { and, groupPredicate } from "./predicates.js";
import { canonicalSession, canonicalSessions, canonicalVisitors, join, p, raw, scalar, SITE_PARAM, type Sql, sql } from "./sql.js";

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
  const read = [
    ...(local.length > 0 ? [sliceRows(plan, local, shape)] : []),
    ...fine.map((segment) => fineRows(plan, segment, shape)),
    ...(plan.geoContainment ? [geoContainment(query, plan, shape)] : []),
  ];
  // The rollups count everyone: an excluded visitor's own rows, copied, are taken back out of their buckets.
  const correcting = query.site.excludedVisitors > 0 && local.length > 0;
  const parts = correcting ? [...read.map((part) => withNoCorrection(part, plan.events)), correctionRows(plan, local, shape)] : read;
  const rows = join(parts, "\nUNION ALL\n");
  const additive = additiveOf(plan.events, correcting);
  const visitorSet = correcting
    ? sql`bitmapAndnot(${canonicalVisitors(raw("groupBitmapMergeState(u.visitors)"))}, ${canonicalVisitors(raw("groupBitmapMergeState(u.minus_visitors)"))})`
    : canonicalVisitors(raw("groupBitmapMergeState(u.visitors)"));
  const sessionSet = correcting
    ? sql`bitmapAndnot(${canonicalSessions(raw("groupBitmapMergeState(u.sessions)"))}, ${canonicalSessions(raw("groupBitmapMergeState(u.minus_sessions)"))})`
    : canonicalSessions(raw("groupBitmapMergeState(u.sessions)"));
  const sets = sql`bitmapCardinality(${visitorSet}) AS visitors, bitmapCardinality(${sessionSet}) AS sessions${
    plan.bounces ? sql`, bitmapAndnotCardinality(${sessionSet}, ${continuedSessions(plan)}) AS bounces` : raw("")
  }`;
  const counted = sql`${sets}, ${additive}`;
  if (shape.kind === "trend") {
    return sql`SELECT k AS bucket, ${counted} FROM (${rows}) AS u GROUP BY GROUPING SETS ((k), ())`;
  }
  if (plan.decode !== "shown_rows") return sql`SELECT k AS value, ${counted} FROM (${rows}) AS u GROUP BY k`;
  const sums = sql`SELECT k, ${additive} FROM (${join(parts.map((part) => withoutSets(part, plan.events, correcting)), "\nUNION ALL\n")}) AS u GROUP BY k`;
  const shownSort = raw(shape.sort === "events" ? "events" : "pageviews");
  const shown = sql`SELECT k FROM (${sums}) WHERE ${shownSort} != 0 ORDER BY ${shownSort} ${raw(shape.order === "asc" ? "ASC" : "DESC")}, k ASC LIMIT ${p.uint32(shape.limit! + 1)}`;
  const decoded = sql`SELECT k, ${sets}
FROM (${join(
    parts.map((part) => sql`SELECT * FROM (${part}) WHERE k IN (${shown})`),
    "\nUNION ALL\n",
  )}) AS u GROUP BY k`;
  return sql`SELECT a.k AS value, d.visitors AS visitors, d.sessions AS sessions, a.pageviews AS pageviews${raw(plan.events ? ", a.events AS events" : "")}${raw(plan.bounces ? ", d.bounces AS bounces" : "")}
FROM (${sums}) AS a LEFT JOIN (${decoded}) AS d ON d.k = a.k`;
}

function additiveOf(events: boolean, correcting: boolean): Sql {
  if (!correcting) return raw(events ? "sum(u.pageviews) AS pageviews, sum(u.events) AS events" : "sum(u.pageviews) AS pageviews");
  return raw(
    events
      ? "sum(u.pageviews) - sum(u.minus_pageviews) AS pageviews, sum(u.events) - sum(u.minus_events) AS events"
      : "sum(u.pageviews) - sum(u.minus_pageviews) AS pageviews",
  );
}

const EMPTY_BITMAP = raw("bitmapBuild(CAST([], 'Array(UInt32)'))");

/** A part read without exclusions to take out: its columns, then the correction's, empty. */
function withNoCorrection(part: Sql, events: boolean): Sql {
  return sql`SELECT *, ${EMPTY_BITMAP} AS minus_visitors, ${EMPTY_BITMAP} AS minus_sessions, toUInt64(0) AS minus_pageviews${raw(events ? ", toUInt64(0) AS minus_events" : "")} FROM (${part})`;
}

/**
 * What the excluded visitors add to the rollup buckets the plan reads, from their copied rows
 * (`site_excluded_events`): the same slice, filters and local days as `sliceRows`, as the
 * correction columns of a part, so `rollupVisitSide` subtracts their counts and their numbers.
 */
function correctionRows(plan: RollupVisits, segments: readonly LocalSegment[], shape: RollupShape): Sql {
  const day = raw(LOCAL_DAY("e.timestamp"));
  const covered = join(
    segments.map((segment) =>
      segment.kind === "local_month"
        ? sql`toStartOfMonth(${day}) = toDate(${p.string(segment.month)})`
        : sql`${day} BETWEEN toDate(${p.string(segment.from)}) AND toDate(${p.string(segment.to)})`,
    ),
    " OR ",
  );
  const filters = [plan.values, plan.pair?.values].filter((group): group is FilterGroup => group !== undefined);
  const predicates = filters.map((group) => groupPredicate(group, raw(`toString(e.${DIMENSIONS[group.dimension.key as ColumnDimensionName].column})`)));
  const k = shape.kind === "trend" ? bucketKey(day, shape.interval) : sliceValue(plan.slice);
  return sql`SELECT ${k} AS k, ${EMPTY_BITMAP} AS visitors, ${EMPTY_BITMAP} AS sessions, toUInt64(0) AS pageviews${raw(plan.events ? ", toUInt64(0) AS events" : "")},
  groupBitmapStateIf(e.visitor_no, e.visitor_no != 0) AS minus_visitors, groupBitmapStateIf(e.session_no, e.session_no != 0) AS minus_sessions,
  countIf(e.event = ${p.string(PAGEVIEW_EVENT)}) AS minus_pageviews${raw(plan.events ? ", count() AS minus_events" : "")}
FROM site_excluded_events(site_id = ${SITE_PARAM}) AS e
WHERE ${and([plan.slice === "page" ? sql`e.event = ${p.string(PAGEVIEW_EVENT)}` : undefined, sql`(${covered})`, ...predicates])}
GROUP BY k`;
}

/**
 * The range's sessions with an event besides their entry, by canonical number, a constant of the
 * statement: the continued slice's month rows for the plan's whole months and its day rows for every
 * other day, so no edge day reads the events for it.
 */
function continuedSessions(plan: RollupVisits): Sql {
  const buckets = join(
    plan.segments.map((segment) =>
      segment.kind === "local_month"
        ? sql`(r.tier = 'month' AND r.bucket = toDate(${p.string(segment.month)}))`
        : sql`(r.tier = 'day' AND r.bucket BETWEEN toDate(${p.string(segment.from)}) AND toDate(${p.string(segment.to)}))`,
    ),
    " OR ",
  );
  return scalar(
    "continued_sessions",
    sql`SELECT ${canonicalSessions(raw("groupBitmapMergeState(r.sessions)"))} FROM site_visit_rollups(site_id = ${SITE_PARAM}) AS r
WHERE r.dim = ${p.string(CONTINUED_SLICE)} AND r.fdim = '' AND r.tz_gen = ${p.uint32(plan.gen)} AND r.build IN (0, ${p.uint32(plan.build)}) AND (${buckets})`,
  );
}

function withoutSets(part: Sql, events: boolean, correcting: boolean): Sql {
  const counts = events ? ["pageviews", "events"] : ["pageviews"];
  const columns = correcting ? [...counts, ...counts.map((column) => `minus_${column}`)] : counts;
  return sql`SELECT k, ${raw(columns.join(", "))} FROM (${part})`;
}

function sliceValue(slice: RollupDimension, alias = "e"): Sql {
  if (slice === "total") return raw("''");
  return raw(`toString(${alias}.${DIMENSIONS[slice].column})`);
}

function bucketKey(day: Sql, interval: RollupShape["interval"]): Sql {
  if (interval === "day") return sql`toString(${day})`;
  if (interval === "week") return sql`toString(toMonday(${day}))`;
  return sql`toString(toStartOfMonth(${day}))`;
}

const LOCAL_DAY = (time: string) =>
  `toDate(toDateTime(${time}, 'UTC') + toIntervalSecond(dictGetOrDefault('site_calendar_dict', 'offset_s', toUInt64({site_id:UInt32}), toDateTime(${time}, 'UTC'), toInt32(0))), 'UTC')`;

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
  // `rows` counts the events carrying the slice's value, as `pageviews` counts its pageviews.
  return sql`SELECT ${k} AS k, r.visitors AS visitors, r.sessions AS sessions, r.pageviews AS pageviews${raw(plan.events ? ", r.rows AS events" : "")}
FROM site_visit_rollups(site_id = ${SITE_PARAM}) AS r
WHERE r.dim = ${p.string(plan.slice)} AND r.build IN (0, ${p.uint32(plan.build)}) AND ${filter} AND (${buckets})`;
}

function fineRows(plan: RollupVisits, segment: FineDaysSegment, shape: RollupShape): Sql {
  const filters = [plan.values, plan.pair?.values].filter((group): group is FilterGroup => group !== undefined);
  const predicates = filters.map((group) => groupPredicate(group, raw(`toString(e.${DIMENSIONS[group.dimension.key as ColumnDimensionName].column})`)));
  const value = sliceValue(plan.slice);
  if (segment.source === "session_hours") {
    if (plan.events) throw new Error("session_hours rows hold no event counts; planVisits reads a report counting events from the events");
    const k = shape.kind === "trend" ? bucketKey(raw(LOCAL_DAY("e.hour")), shape.interval) : value;
    return sql`SELECT ${k} AS k, groupBitmapStateIf(e.visitor_no, e.visitor_no != 0) AS visitors, groupBitmapStateIf(e.session_no, e.session_no != 0) AS sessions, sum(e.pageviews) AS pageviews
FROM site_session_hours(site_id = ${SITE_PARAM}) AS e
WHERE e.hour >= ${p.instant(segment.start)} AND e.hour < ${p.instant(segment.end)}${predicates.length > 0 ? sql` AND ${and(predicates)}` : raw("")}
GROUP BY k`;
  }
  const page = plan.slice === "page";
  const k = shape.kind === "trend" ? bucketKey(raw(LOCAL_DAY("e.timestamp")), shape.interval) : value;
  return sql`SELECT ${k} AS k, groupBitmapState(e.visitor_no) AS visitors, groupBitmapState(e.session_no) AS sessions, countIf(e.event = ${p.string(PAGEVIEW_EVENT)}) AS pageviews${raw(plan.events ? ", count() AS events" : "")}
FROM site_events_v2(site_id = ${SITE_PARAM}) AS e
WHERE ${and([
    page ? sql`e.event = ${p.string(PAGEVIEW_EVENT)}` : undefined,
    sql`e.timestamp >= ${p.instant(segment.start)} AND e.timestamp < ${p.instant(segment.end)}`,
    ...predicates,
  ])}
GROUP BY k`;
}

function geoContainment(query: ResolvedQuery, plan: RollupVisits, shape: RollupShape): Sql {
  const group = plan.geoContainment!;
  const geo = group.dimension.key as ColumnDimensionName;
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
  const selected = sql`(SELECT ${canonicalSessions(raw("groupBitmapMergeState(sessions)"))} FROM (${sessionsOfGeo}))`;
  const passes = groupPredicate(group, raw(`toString(m.${DIMENSIONS[geo].column})`));
  const page = plan.slice === "page";
  const k =
    shape.kind === "trend"
      ? bucketKey(raw(LOCAL_DAY("m.timestamp")), shape.interval)
      : plan.slice === "total"
        ? raw("''")
        : raw(`toString(m.${DIMENSIONS[plan.slice].column})`);
  return sql`SELECT ${k} AS k, groupBitmapState(m.visitor_no) AS visitors, groupBitmapState(m.session_no) AS sessions, countIf(m.event = ${p.string(PAGEVIEW_EVENT)}) AS pageviews${raw(plan.events ? ", count() AS events" : "")}
FROM site_geo_mixed_rows(site_id = ${SITE_PARAM}) AS m
WHERE ${and([
    page ? sql`m.event = ${p.string(PAGEVIEW_EVENT)}` : undefined,
    sql`m.timestamp >= ${p.instant(query.window.start)} AND m.timestamp < ${p.instant(query.window.end)}`,
    sql`NOT ${passes}`,
    sql`bitmapContains(${selected}, ${canonicalSession(raw("m.session_no"))})`,
  ])}
GROUP BY k`;
}
