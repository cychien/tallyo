import { PAGEVIEW_EVENT } from "../../ingest/index.js";
import { type Interval, isSubDay } from "../intervals.js";
import { METRICS, type MetricName, ROWS_MAX_DAYS } from "../catalog.js";
import { cannotMatchPageview } from "../matcher.js";
import { type MetricKey, ranksOnlyNonZero } from "../model.js";
import {
  addDays,
  type FilterGroup,
  localMidnight,
  offsetMs,
  type ResolvedDimension,
  type ResolvedMetric,
  type ResolvedQuery,
  type ResolvedReport,
  type UtcWindow,
} from "../resolve.js";
import { and, carries, dimensionExpr, groupedValue, groupPredicate, matcherPredicate } from "./predicates.js";
import {
  attributedFilter,
  continuedSessions,
  CONVERSION_EVENTS,
  EVENTS,
  EVENTS_V2,
  eventSelection,
  firstTouchFieldsOf,
  firstTouchSource,
  firstTouchValue,
  inSessionHours,
  isSessionLevel,
  lastNonDirectCredit,
  type RowSource,
  rowsSource,
  SESSION_HOURS,
  selectSessions,
} from "./source.js";
import { countsBounces, countsEvents, planConversions, planVisits, type VisitPlan, windowDays } from "../plan.js";
import { type ConversionCoverage, conversionCoverageQuery, type CoverageRow, rollupConversionSide, uncovered } from "./conversions.js";
import { anyPending, pendingDevices, pendingRow } from "./conversions.js";
import { rollupVisitSide } from "./rollup.js";
import { stampedValue, stampHasTouch, stampsCredit } from "./stamp.js";
import { canonicalSessions, join, p, raw, SharedSubqueries, sessionsOf, SITE_PARAM, type Sql, sql, type TenantQuery, tenantQuery, visitorsOf } from "./sql.js";

type Report<K extends ResolvedReport["kind"]> = Extract<ResolvedReport, { kind: K }>;
type Query<K extends ResolvedReport["kind"]> = ResolvedQuery & { readonly report: Report<K> };

/** Metric values by MetricKey, as ClickHouse returns them (UInt64 counts arrive as strings). */
export type MetricRow = Readonly<Record<string, string | number | null>>;

export type TrendRow = MetricRow & { readonly bucket: string };

/**
 * Totals and the series in one query: each side groups by `GROUPING SETS ((bucket), ())`, so
 * uniqExact totals are true totals, not sums of buckets; the totals row has bucket ''. Buckets cut
 * in the site's timezone (D13). Visit metrics count the selected sessions' rows; conversion
 * metrics count the window's conversions whose attributed values pass the session-level and geo
 * filters (A10), credited by the query's model, so a filtered view equals the matching ranking row.
 */
export function compileTrend(query: Query<"trend">, plan: VisitPlan = planVisits(query), coverage: ConversionCoverage = uncovered(query)): TenantQuery<TrendRow> {
  const report = query.report;
  const bucket = bucketExpr(report.interval, query.site.timezone);
  const shared = new SharedSubqueries();
  const conversionPlan = hasConversions(report.metrics) ? planConversions(query) : undefined;
  const conversions = conversionPlan?.source === "rows" ? conversionSide(query, report.metrics, report.attribution, report.lookbackDays, undefined, shared) : undefined;
  const visitSide =
    plan.source === "rollups"
      ? rollupVisitSide(query, plan, { kind: "trend", interval: dayInterval(report.interval) })
      : sql`SELECT ${bucket} AS bucket, ${visitAggregates(query)} FROM (${visitRows(query, { ts: true }, conversions && shared)}) GROUP BY GROUPING SETS ((bucket), ())`;
  const select = finalMetrics(report.metrics);
  if (!conversionPlan) {
    return tenantQuery(query.site, sql`SELECT v.bucket AS bucket, ${select} FROM (${visitSide}) AS v`);
  }
  const conversionAggregate =
    conversionPlan.source === "rollups"
      ? rollupConversionSide(query, conversionPlan, coverage, { kind: "trend", bucket: (day) => dayBucket(dayInterval(report.interval), day), months: report.interval === "month" }, shared)
      : sql`SELECT ${bucket} AS bucket, ${conversions!.aggregates} FROM (${conversions!.rows}) GROUP BY GROUPING SETS ((bucket), ())`;
  return tenantQuery(
    query.site,
    sql`SELECT bucket, ${select} FROM (${visitSide}) AS v FULL OUTER JOIN (${conversionAggregate}) AS c USING (bucket)`,
    shared,
  );
}

export function coveragePrelude(query: ResolvedQuery): TenantQuery<CoverageRow> | undefined {
  if (query.report.kind === "funnel" || !hasConversions(query.report.metrics)) return undefined;
  const plan = planConversions(query);
  return plan.source === "rollups" ? tenantQuery(query.site, conversionCoverageQuery(query, plan)) : undefined;
}

export type RankingRow = MetricRow & {
  readonly value: string;
  readonly total_values: string;
  readonly total_conversions: string;
  readonly total_only_direct: string;
  readonly total_from_earlier: string;
};

/**
 * Ranking by any dimension under the query's attribution. The value a conversion is credited to
 * always comes from one events row: the model picks the row (the conversion itself, the latest
 * non-Direct entry within 90 days before it, or the person's first touch), the dimension picks the
 * column. Visit metrics count a person or session under every value it had in the window, or under
 * its first-touch value under first touch. Sorted by the requested metric, `LIMIT limit + 1` to
 * report `truncated`; ties broken by value. Window sums carry the Direct share line (D49).
 */
export function compileRanking(query: Query<"ranking">, plan: VisitPlan = planVisits(query), coverage: ConversionCoverage = uncovered(query)): TenantQuery<RankingRow> {
  const report = query.report;
  const dimension = report.dimension;
  const shared = new SharedSubqueries();
  const conversionPlan = hasConversions(report.metrics) ? planConversions(query) : undefined;
  const conversions = conversionPlan?.source === "rows" ? conversionSide(query, report.metrics, report.attribution, report.lookbackDays, dimension, shared) : undefined;
  const visitSide =
    plan.source === "rollups"
      ? rollupVisitSide(query, plan, { kind: "ranking", sort: report.sort, order: report.order, limit: report.limit })
      : report.attribution === "first_touch"
        ? firstTouchVisits(query, dimension, conversions && shared)
        : sql`SELECT value_text AS value, ${visitAggregates(query)} FROM (${visitRows(query, { value: groupedValue(dimension, dimensionExpr(dimension)) }, conversions && shared)}) GROUP BY value`;
  const select = finalMetrics(report.metrics);
  // A tag ranking counts a conversion under every tag of its link, so the Direct share line counts the conversions once, before they spread.
  const spread = dimension.kind === "builtin" && dimension.lookup?.kind === "tags" && conversions !== undefined;
  const conversionRows = conversions && (spread ? sql`SELECT * FROM ${shared.share(conversions, conversions.rows)}` : conversions.rows);
  const onceTotals = spread
    ? sql`SELECT count() AS n_conv, countIf(NOT has_touch AND own_channel = ${p.string("Direct")}) AS only_direct, countIf(has_touch AND own_channel = ${p.string("Direct")}) AS from_earlier FROM (${conversionRows!})`
    : undefined;
  const totals = onceTotals
    ? raw("count() OVER () AS total_values, d.n_conv AS total_conversions, d.only_direct AS total_only_direct, d.from_earlier AS total_from_earlier")
    : conversionPlan
      ? raw(
          "count() OVER () AS total_values, sum(c.n_conv) OVER () AS total_conversions, sum(c.only_direct) OVER () AS total_only_direct, sum(c.from_earlier) OVER () AS total_from_earlier",
        )
      : raw("count() OVER () AS total_values, 0 AS total_conversions, 0 AS total_only_direct, 0 AS total_from_earlier");
  const conversionAggregate =
    conversionPlan?.source === "rollups"
      ? rollupConversionSide(query, conversionPlan, coverage, { kind: "ranking", bucket: (day) => day, months: true }, shared)
      : conversions && sql`SELECT ${groupedValue(dimension, raw("cr_dim"))} AS value, ${conversions.aggregates} FROM (${conversionRows!}) GROUP BY value`;
  const joined = conversionAggregate ? sql`(${visitSide}) AS v FULL OUTER JOIN (${conversionAggregate}) AS c USING (value)` : sql`(${visitSide}) AS v`;
  const from = onceTotals ? sql`${joined} CROSS JOIN (${onceTotals}) AS d` : joined;
  const sortExpr = raw(`\`${report.sort}\``);
  const ranked = sql`SELECT value, ${select}, ${totals}
FROM ${from}`;
  // The window totals are taken before the zero rows go, so the Direct share line still counts every conversion.
  const kept = ranksOnlyNonZero(report.sort) ? sql`SELECT * FROM (${ranked}) WHERE ifNull(${sortExpr}, 0) != 0` : ranked;
  return tenantQuery(
    query.site,
    sql`${kept}
ORDER BY ${sortExpr} ${raw(report.order === "asc" ? "ASC" : "DESC")} NULLS LAST, value ASC
LIMIT ${p.uint32(report.limit + 1)}`,
    shared,
  );
}

// ---------------------------------------------------------------------------------------------

const ROW_VISIT_AGGREGATES = raw("uniqExact(pid) AS visitors, uniqExact(session_id) AS sessions, sum(pageviews) AS pageviews");
const NUMBERED_VISIT_AGGREGATES = sql`${visitorsOf(raw("groupBitmapStateIf(visitor_no, visitor_no != 0)"))} AS visitors, ${sessionsOf(raw("groupBitmapStateIf(session_no, session_no != 0)"))} AS sessions, sum(pageviews) AS pageviews`;

/**
 * Past ROWS_MAX_DAYS on a site whose history is numbered, visit rows count persons and sessions by
 * their numbers, relabelled as the rollups are, and select sessions by number bitmaps.
 */
function countsByNumber(query: ResolvedQuery): boolean {
  const report = query.report;
  return query.site.rollups.ready && windowDays(query) > ROWS_MAX_DAYS && !(report.kind !== "funnel" && report.attribution === "first_touch");
}

/**
 * `count()` is the events metric: a report that counts events reads one row per event (`readsSessionHours`).
 * Bounces are the sessions not among the window's continued ones, whichever bucket or value a row falls
 * in: by each row's `continued` flag (`visitRows`), or by number against the window's bitmap. Both come
 * from the rows the report itself reads, so a report over rows never leans on the rollups.
 */
function visitAggregates(query: ResolvedQuery): Sql {
  const numbered = countsByNumber(query);
  return join(
    [
      numbered ? NUMBERED_VISIT_AGGREGATES : ROW_VISIT_AGGREGATES,
      ...(countsEvents(query) ? [raw("count() AS events")] : []),
      ...(countsBounces(query)
        ? [
            numbered
              ? sql`bitmapAndnotCardinality(${canonicalSessions(raw("groupBitmapStateIf(session_no, session_no != 0)"))}, (${continuedSessions(visitSource(query), query.window, true)})) AS bounces`
              : raw("uniqExactIf(session_id, NOT continued) AS bounces"),
          ]
        : []),
    ],
    ", ",
  );
}

/** Where a report's visit rows come from: session_hours when that gives the same answer, else the events. */
function visitSource(query: ResolvedQuery): RowSource {
  return readsSessionHours(query) ? SESSION_HOURS : countsByNumber(query) ? EVENTS_V2 : EVENTS;
}


function dayBucket(interval: "day" | "week" | "month", day: Sql): Sql {
  const start = interval === "day" ? day : interval === "week" ? sql`toMonday(${day})` : sql`toStartOfMonth(${day})`;
  return sql`toString(${start})`;
}

/** The bucket an instant (by default the row's `ts`) falls in, named as the series names it (`intervals.ts`). */
export function bucketExpr(interval: Interval, timezone: string, ts: Sql = raw("ts")): Sql {
  const tz = p.string(timezone);
  if (interval === "hour") return sql`formatDateTime(toStartOfHour(${ts}, ${tz}), '%Y-%m-%dT%H:00', ${tz})`;
  if (interval === "minute") return sql`formatDateTime(toStartOfMinute(${ts}, ${tz}), '%Y-%m-%dT%H:%i', ${tz})`;
  const date = sql`toDate(${ts}, ${tz})`;
  const start = interval === "day" ? date : interval === "week" ? sql`toMonday(${date})` : sql`toStartOfMonth(${date})`;
  return sql`toString(${start})`;
}

/** Rollups hold whole days; a sub-day trend never plans onto them (`planVisits`, `planConversions`). */
function dayInterval(interval: Interval): "day" | "week" | "month" {
  if (isSubDay(interval)) throw new Error(`A ${interval} trend reads rows, not day rollups`);
  return interval;
}

/**
 * Whether the visit rows can come from session_hours with the same answer as from the events: every
 * filter, and a ranking's own dimension unless first touch groups by it, is a column of session_hours
 * (geo filters then select sessions by containment there as on the events), and every local midnight
 * of the window is a whole UTC hour, so no hour row straddles the window's ends or two buckets, and the
 * report does not count events.
 */
export function readsSessionHours(query: ResolvedQuery): boolean {
  const report = query.report;
  // Counted by number, an event-level filter selects sessions by a bitmap built from the events, so it needs no column here.
  const numbered = countsByNumber(query);
  const dimensions = [
    ...query.filters.map((group) => group.dimension).filter((dimension) => !numbered || isSessionLevel(dimension) || inSessionHours(dimension)),
    ...(report.kind === "ranking" && report.attribution !== "first_touch" ? [report.dimension] : []),
  ];
  return !countsEvents(query) && dimensions.every(inSessionHours) && midnightsOnWholeHours(query.window) && hoursFitBuckets(query);
}

/**
 * session_hours rows are UTC hours: an hourly trend reads them only where every local hour of the
 * window starts on a UTC hour (no half-hour zone or half-hour DST shift), and a minute trend never.
 */
function hoursFitBuckets(query: ResolvedQuery): boolean {
  const report = query.report;
  if (report.kind !== "trend" || !isSubDay(report.interval)) return true;
  if (report.interval === "minute") return false;
  const { from, to, timezone } = query.window.dates;
  const end = localMidnight(addDays(to, 1), timezone).getTime();
  for (let at = localMidnight(from, timezone).getTime(); at < end; at += HOUR_MS) {
    if (offsetMs(new Date(at), timezone) % HOUR_MS !== 0) return false;
  }
  return true;
}

function midnightsOnWholeHours(window: UtcWindow): boolean {
  const { from, to, timezone } = window.dates;
  for (let date = from; date <= addDays(to, 1); date = addDays(date, 1)) {
    if (localMidnight(date, timezone).getTime() % HOUR_MS !== 0) return false;
  }
  return true;
}

const HOUR_MS = 3_600_000;

/**
 * The selected sessions' rows in the window (D18, D41), each with `pid`, `session_id`, `pageviews`
 * and, when asked, `ts` and the ranking's `value_text`. Under first touch, persons are selected by
 * their first-touch values for the attributed groups, so those rows join `firstTouchSource`.
 * Read from session_hours instead of the events when that gives the same answer (`readsSessionHours`).
 */
function visitRows(query: ResolvedQuery, wanted: { readonly ts?: boolean; readonly value?: Sql }, shared?: SharedSubqueries): Sql {
  const report = query.report;
  const firstTouch = report.kind !== "funnel" && report.attribution === "first_touch";
  const numbered = countsByNumber(query);
  const source = visitSource(query);
  const hourly = source === SESSION_HOURS;
  // Session sets over session_hours are read by the visit side only, so there is nothing to share.
  const selection = selectSessions(query.filters, query.window, { firstTouch, source, numbered }, hourly ? undefined : shared);
  const dimensionCarries = report.kind === "ranking" && !firstTouch ? carries(report.dimension) : undefined;
  const rows = rowsSource(source, {
    window: query.window,
    columns: [
      ...(wanted.ts ? [raw(`e.${source.time} AS ts`)] : []),
      raw("e.session_id AS session_id"),
      ...(numbered ? [raw("e.visitor_no AS visitor_no"), raw("e.session_no AS session_no")] : []),
      hourly ? raw("e.pageviews AS pageviews") : sql`toUInt64(e.event = ${p.string(PAGEVIEW_EVENT)}) AS pageviews`,
      ...(countsBounces(query) && !numbered ? [sql`e.session_id IN (${continuedSessions(source, query.window, false)}) AS continued`] : []),
      ...(wanted.value ? [sql`${wanted.value} AS value_text`] : []),
    ],
    where: selection || dimensionCarries ? and([selection?.predicate, dimensionCarries]) : undefined,
  });
  const ftGroups = firstTouch ? query.filters.filter((group) => attributedFilter(group.dimension)) : [];
  if (ftGroups.length === 0) return rows;
  return sql`SELECT r.* FROM (${rows}) AS r
LEFT JOIN (${firstTouchSource(ftGroups.flatMap((group) => firstTouchFieldsOf(group.dimension)))}) AS ft ON ft.pid = r.pid
WHERE ${firstTouchPasses(ftGroups)}`;
}

function firstTouchPasses(groups: readonly FilterGroup[]): Sql {
  return and(groups.map((group) => groupPredicate(group, firstTouchValue(group.dimension))));
}

/** Under first touch: visit metrics per person, then grouped by the person's first-touch value. */
function firstTouchVisits(query: Query<"ranking">, dimension: ResolvedDimension, shared?: SharedSubqueries): Sql {
  const visits = visitRows(query, {}, shared);
  // A session belongs to one person (persons merge whole browsers), so per-person session counts add up.
  const events = countsEvents(query);
  const bounces = countsBounces(query);
  const perPerson = sql`SELECT pid, uniqExact(session_id) AS sessions, sum(pageviews) AS pageviews${raw(events ? ", count() AS events" : "")}${raw(bounces ? ", uniqExactIf(session_id, NOT continued) AS bounces" : "")} FROM (${visits}) GROUP BY pid`;
  return sql`SELECT ${groupedValue(dimension, firstTouchValue(dimension))} AS value, count() AS visitors, sum(a.sessions) AS sessions, sum(a.pageviews) AS pageviews${raw(events ? ", sum(a.events) AS events" : "")}${raw(bounces ? ", sum(a.bounces) AS bounces" : "")}
FROM (${perPerson}) AS a
LEFT JOIN (${firstTouchSource(firstTouchFieldsOf(dimension))}) AS ft ON ft.pid = a.pid
GROUP BY value`;
}

interface ConversionSide {
  /** Credited conversion rows: pid, ts, g_i flags, is_order, amount, has_touch, own_channel, cr_dim. */
  readonly rows: Sql;
  readonly aggregates: Sql;
}

function goalMetrics(metrics: readonly ResolvedMetric[]) {
  const goals: Extract<ResolvedMetric, { kind: "goal" }>[] = [];
  for (const metric of metrics) {
    if (metric.kind === "goal" && !goals.some((goal) => goal.goalId === metric.goalId)) goals.push(metric);
  }
  return goals;
}

function wantsOrders(metrics: readonly ResolvedMetric[]): boolean {
  return metrics.some((metric) => metric.kind === "base" && METRICS[metric.name].attributed);
}

/**
 * Whether a trend's or ranking's conversion rows can come from conversion_events with the same answer
 * as from the events: it holds every order row, so this is whether no goal can match a pageview.
 */
export function readsConversionEvents(query: ResolvedQuery): boolean {
  const report = query.report;
  return report.kind !== "funnel" && cannotMatchPageview(goalMetrics(report.metrics).map((goal) => goal.matcher));
}


/**
 * The window's conversions (goal rows and the earliest row of each order, D6), credited by the
 * model for every attributed filter column and the ranking dimension, kept when their attributed
 * values pass the session-level and geo groups and their session passes the other event-level
 * groups (A10). Undefined when the report asks for no conversion metric.
 */
function hasConversions(metrics: readonly ResolvedMetric[]): boolean {
  return goalMetrics(metrics).length > 0 || wantsOrders(metrics);
}

function conversionSide(
  query: ResolvedQuery,
  metrics: readonly ResolvedMetric[],
  attribution: "last_non_direct" | "first_touch" | "converting_session",
  lookbackDays: number,
  dimension: ResolvedDimension | undefined,
  shared: SharedSubqueries,
): ConversionSide | undefined {
  const goals = goalMetrics(metrics);
  const orders = wantsOrders(metrics);
  if (goals.length === 0 && !orders) return undefined;

  const attributedGroups = query.filters.filter((group) => attributedFilter(group.dimension));
  const otherGroups = query.filters.filter((group) => !attributedFilter(group.dimension));
  const credited = [
    ...attributedGroups.map((group, index) => ({ name: `f${index}`, dimension: group.dimension })),
    ...(dimension ? [{ name: "dim", dimension }] : []),
  ];

  const goalFlags = goals.map((goal, index) => sql`${matcherPredicate(goal.matcher)} AS g_${raw(String(index))}`);
  const isConversion = join(
    [...goals.map((goal) => matcherPredicate(goal.matcher)), ...(orders ? [raw("e.order_id != ''")] : [])],
    " OR ",
  );
  const amount = sql`if(e.order_id = '', 0, toFloat64(e.revenue) * if(e.currency = ${p.string(query.site.currency)}, 1, tallyo_fx(e.currency, ${p.string(query.site.currency)}, toDate(e.timestamp))))`;
  const devices = stampsCredit(query, attribution, credited.map((column) => column.dimension)) ? pendingDevices() : undefined;
  const inner = rowsSource(devices ? EVENTS_V2 : cannotMatchPageview(goals.map((goal) => goal.matcher)) ? CONVERSION_EVENTS : EVENTS, {
    window: query.window,
    columns: [
      raw("e.timestamp AS ts"),
      raw("e.event_id AS event_id"),
      raw("e.session_id AS session_id"),
      raw("toString(e.session_entry_channel) AS own_channel"),
      raw("e.order_id AS order_id"),
      sql`${amount} AS amount`,
      ...goalFlags,
      ...credited.map((column) => sql`${dimensionExpr(column.dimension)} AS own_${raw(column.name)}`),
      ...(devices
        ? [
            sql`${pendingRow("e", devices)} AS pending`,
            raw("e.session_no AS session_no"),
            sql`${stampHasTouch(lookbackDays)} AS st_touch`,
            ...credited.map((column) => sql`${stampedValue(column.dimension, attribution, lookbackDays)} AS st_${raw(column.name)}`),
          ]
        : []),
    ],
    // Past ROWS_MAX_DAYS the selection applies as the rows are read; an order's first row in the window comes from order_index.
    where: devices ? and([sql`(${isConversion})`, eventSelection(otherGroups, query.window, "e", shared, EVENTS, true)]) : sql`(${isConversion})`,
  });
  const goalNames = goals.map((_, index) => `g_${index}`);
  // Selected rows are few enough to hold; a long window's unselected conversions are read again instead.
  const conversionRows = (orders && goals.length > 0 && !devices) || (devices && otherGroups.length > 0) ? sql`SELECT * FROM ${shared.share({}, inner)}` : inner;
  const goalRows = sql`SELECT *, 0 AS is_order FROM (${conversionRows})${orders ? raw(" WHERE order_id = ''") : raw("")}`;
  const firstInWindow = sql`SELECT order_id, min((timestamp, event_id)) AS first FROM site_order_index(site_id = ${SITE_PARAM})
    WHERE timestamp >= ${p.instant(query.window.start)} AND timestamp < ${p.instant(query.window.end)}${
      otherGroups.length > 0 ? sql` AND order_id IN (SELECT order_id FROM (${conversionRows}) WHERE order_id != '')` : raw("")
    }
    GROUP BY order_id`;
  const orderRows = devices
    ? sql`SELECT c.*, (c.ts, c.event_id) = f.first AS is_order FROM (${conversionRows}) AS c INNER JOIN (${firstInWindow}) AS f ON f.order_id = c.order_id WHERE c.order_id != ''`
    : sql`SELECT *, row_number() OVER (PARTITION BY order_id ORDER BY ts, event_id) = 1 AS is_order FROM (${conversionRows}) WHERE order_id != ''`;
  const deduped = !orders ? goalRows : goals.length === 0 ? orderRows : sql`${goalRows} UNION ALL ${orderRows}`;
  const base = sql`SELECT * FROM (${deduped}) WHERE ${and([
    raw(`(${[...goalNames, "is_order"].join(" OR ")})`),
    devices ? undefined : eventSelection(otherGroups, query.window, "", shared, EVENTS),
  ])}`;

  const passthrough = ["pid", "ts", "session_id", "own_channel", "is_order", "amount", ...goalNames];
  const queryTime = creditAndFilter(
    query,
    devices ? sql`SELECT * FROM (${base}) WHERE pending` : base,
    {
      attribution,
      lookbackDays,
      credited,
      attributedGroups,
      passthrough,
      convertersOnly: devices !== undefined || !goals.some((goal) => goal.matcher.kind === "pageview"),
      touchesWhen: devices && anyPending(devices),
    },
    shared,
  );
  // Stamped rows carry their credit; the rows of persons whose stamp may be stale are credited from the touches.
  const rows = devices
    ? sql`SELECT ${raw([...passthrough, ...credited.map((column) => `st_${column.name} AS cr_${column.name}`), "st_touch AS has_touch"].join(", "))}
        FROM (${base}) WHERE NOT pending${attributedGroups.length > 0 ? sql` AND ${and(attributedGroups.map((group, index) => groupPredicate(group, raw(`st_f${index}`))))}` : raw("")}
        UNION ALL ${queryTime}`
    : queryTime;

  const aggregates = join(
    [
      ...goals.map((_, index) => raw(`uniqExactIf(pid, g_${index}) AS goal_${index}`)),
      raw("countIf(is_order) AS orders, sumIf(amount, is_order) AS revenue_raw, uniqExactIf(pid, is_order) AS paying"),
      sql`count() AS n_conv, countIf(NOT has_touch AND own_channel = ${p.string("Direct")}) AS only_direct, countIf(has_touch AND own_channel = ${p.string("Direct")}) AS from_earlier`,
    ],
    ", ",
  );
  return { rows, aggregates };
}

/**
 * Credits rows (conversions, or a funnel's step-1 events) by the model for every column in
 * `credited` (`cr_<name>`), then keeps those whose attributed values pass the session-level and geo
 * filter groups (A10). `base` yields `pid`, `ts`, `own_channel` and `own_<name>` per credited column.
 */
export function creditAndFilter(
  query: ResolvedQuery,
  base: Sql,
  options: {
    readonly attribution: "last_non_direct" | "first_touch" | "converting_session";
    readonly lookbackDays: number;
    readonly credited: readonly { readonly name: string; readonly dimension: ResolvedDimension }[];
    readonly attributedGroups: readonly FilterGroup[];
    readonly passthrough: readonly string[];
    readonly convertersOnly: boolean;
    readonly creditedWhere?: string;
    readonly touchesWhen?: Sql | undefined;
  },
  shared: SharedSubqueries,
): Sql {
  const { credited, passthrough } = options;
  const readsBaseRepeatedly = options.attribution === "first_touch" || (options.attribution === "last_non_direct" && options.convertersOnly);
  const conversions = readsBaseRepeatedly ? sql`SELECT * FROM ${shared.share("conversions", base)}` : base;
  let rows: Sql;
  if (options.attribution === "last_non_direct") {
    rows = lastNonDirectCredit({
      window: query.window,
      lookbackDays: options.lookbackDays,
      conversions,
      columns: credited.map((column) => ({ name: column.name, expr: dimensionExpr(column.dimension) })),
      passthrough,
      convertersOnly: options.convertersOnly,
      creditedWhere: options.creditedWhere,
      touchesWhen: options.touchesWhen,
    });
  } else if (options.attribution === "first_touch") {
    rows = sql`SELECT ${join(
      [
        ...passthrough.map((name) => raw(`c.${name} AS ${name}`)),
        ...credited.map((column) => sql`${firstTouchValue(column.dimension)} AS cr_${raw(column.name)}`),
        raw("0 AS has_touch"),
      ],
      ", ",
    )}
FROM (${conversions}) AS c
LEFT JOIN (${firstTouchSource(credited.flatMap((column) => firstTouchFieldsOf(column.dimension)), conversions)}) AS ft ON ft.pid = c.pid`;
  } else {
    rows = sql`SELECT ${join(
      [...passthrough.map((name) => raw(name)), ...credited.map((column) => raw(`own_${column.name} AS cr_${column.name}`)), raw("0 AS has_touch")],
      ", ",
    )} FROM (${base})`;
  }
  if (options.attributedGroups.length === 0) return rows;
  return sql`SELECT * FROM (${rows}) WHERE ${and(options.attributedGroups.map((group, index) => groupPredicate(group, raw(`cr_f${index}`))))}`;
}

/** The result columns, named by MetricKey; rates are NULL when their denominator is zero (A7). */
function finalMetrics(metrics: readonly ResolvedMetric[]): Sql {
  const goals = goalMetrics(metrics);
  const rate = (numerator: string) => `if(v.visitors = 0, NULL, ${numerator} / v.visitors)`;
  const base: Record<MetricName, string> = {
    visitors: "v.visitors",
    sessions: "v.sessions",
    pageviews: "v.pageviews",
    events: "v.events",
    bounce_rate: "if(v.sessions = 0, NULL, v.bounces / v.sessions)",
    orders: "c.orders",
    revenue: "round(c.revenue_raw, 2)",
    paying_visitors: "c.paying",
    revenue_rate: rate("c.paying"),
    revenue_per_visitor: rate("c.revenue_raw"),
  };
  const columns: string[] = [];
  const seen = new Set<MetricKey>();
  for (const metric of metrics) {
    if (seen.has(metric.key)) continue;
    seen.add(metric.key);
    if (metric.kind === "base") {
      columns.push(`${base[metric.name]} AS \`${metric.key}\``);
    } else {
      const index = goals.findIndex((goal) => goal.goalId === metric.goalId);
      columns.push(`${metric.measure === "rate" ? rate(`c.goal_${index}`) : `c.goal_${index}`} AS \`${metric.key}\``);
    }
  }
  if (!seen.has("visitors")) columns.push("v.visitors AS visitors");
  return raw(columns.join(", "));
}
