import { PAGEVIEW_EVENT } from "../../ingest/index.js";
import { type FirstTouchField, METRICS, type MetricName } from "../catalog.js";
import type { Matcher } from "../matcher.js";
import type { MetricKey } from "../model.js";
import {
  addDays,
  type FilterGroup,
  localMidnight,
  type ResolvedDimension,
  type ResolvedMetric,
  type ResolvedQuery,
  type ResolvedReport,
  type UtcWindow,
} from "../resolve.js";
import { and, carries, dimensionExpr, groupPredicate, matcherPredicate } from "./predicates.js";
import {
  attributedFilter,
  CONVERSION_EVENTS,
  EVENTS,
  eventSelection,
  eventsSource,
  firstTouchFieldOf,
  firstTouchSource,
  firstTouchValue,
  inSessionHours,
  lastNonDirectCredit,
  rowsSource,
  SESSION_HOURS,
  selectSessions,
} from "./source.js";
import { join, p, raw, SharedSubqueries, type Sql, sql, type TenantQuery, tenantQuery } from "./sql.js";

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
export function compileTrend(query: Query<"trend">): TenantQuery<TrendRow> {
  const report = query.report;
  const bucket = bucketExpr(report.interval, query.site.timezone);
  const shared = new SharedSubqueries();
  const conversions = conversionSide(query, report.metrics, report.attribution, report.lookbackDays, undefined, shared);
  const visits = visitRows(query, { ts: true }, conversions && shared);
  const visitSide = sql`SELECT ${bucket} AS bucket, ${VISIT_AGGREGATES} FROM (${visits}) GROUP BY GROUPING SETS ((bucket), ())`;
  const select = finalMetrics(report.metrics);
  if (!conversions) {
    return tenantQuery(query.site, sql`SELECT v.bucket AS bucket, ${select} FROM (${visitSide}) AS v`);
  }
  const conversionAggregate = sql`SELECT ${bucket} AS bucket, ${conversions.aggregates} FROM (${conversions.rows}) GROUP BY GROUPING SETS ((bucket), ())`;
  return tenantQuery(
    query.site,
    sql`SELECT bucket, ${select} FROM (${visitSide}) AS v FULL OUTER JOIN (${conversionAggregate}) AS c USING (bucket)`,
    shared,
  );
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
export function compileRanking(query: Query<"ranking">): TenantQuery<RankingRow> {
  const report = query.report;
  const dimension = report.dimension;
  const shared = new SharedSubqueries();
  const conversions = conversionSide(query, report.metrics, report.attribution, report.lookbackDays, dimension, shared);
  const visitSide =
    report.attribution === "first_touch"
      ? firstTouchVisits(query, firstTouchFieldOf(dimension)!, conversions && shared)
      : sql`SELECT value_text AS value, ${VISIT_AGGREGATES} FROM (${visitRows(query, { value: dimensionExpr(dimension) }, conversions && shared)}) GROUP BY value`;
  const select = finalMetrics(report.metrics);
  const totals = conversions
    ? raw(
        "count() OVER () AS total_values, sum(c.n_conv) OVER () AS total_conversions, sum(c.only_direct) OVER () AS total_only_direct, sum(c.from_earlier) OVER () AS total_from_earlier",
      )
    : raw("count() OVER () AS total_values, 0 AS total_conversions, 0 AS total_only_direct, 0 AS total_from_earlier");
  const from = conversions
    ? sql`(${visitSide}) AS v FULL OUTER JOIN (SELECT cr_dim AS value, ${conversions.aggregates} FROM (${conversions.rows}) GROUP BY value) AS c USING (value)`
    : sql`(${visitSide}) AS v`;
  const sortExpr = raw(`\`${report.sort}\``);
  return tenantQuery(
    query.site,
    sql`SELECT value, ${select}, ${totals}
FROM ${from}
ORDER BY ${sortExpr} ${raw(report.order === "asc" ? "ASC" : "DESC")} NULLS LAST, value ASC
LIMIT ${p.uint32(report.limit + 1)}`,
    shared,
  );
}

export type FunnelRow = Readonly<Record<`step_${number}`, string>> & { readonly value: string; readonly is_total: number };

/**
 * D19 person-based funnel. Step 1 is an event in the window whose session the filters select,
 * credited by the model like a conversion (A10); later steps are events strictly later than the
 * step before and within the funnel's window from step 1 (D54), other events allowed between:
 * `windowFunnel(windowMs, 'strict_increase', 'strict_once')` per person, so one event never fills two steps
 * (A9 repeated steps). With a breakdown, each step-1 event carries its credited value and a
 * person counts once, under the value whose attempts got furthest (the earliest such step 1 on
 * ties). The first row (`is_total = 1`) is the whole funnel. Later steps that cannot match a pageview
 * or step 1's event are read from conversion_events instead of the events.
 */
export function compileFunnel(query: Query<"funnel">): TenantQuery<FunnelRow> {
  const report = query.report;
  const shared = new SharedSubqueries();
  const steps = report.steps!;
  const attributedGroups = query.filters.filter((group) => attributedFilter(group.dimension));
  const otherGroups = query.filters.filter((group) => !attributedFilter(group.dimension));
  const credited = [
    ...attributedGroups.map((group, index) => ({ name: `f${index}`, dimension: group.dimension })),
    ...(report.breakdown ? [{ name: "dim", dimension: report.breakdown.dimension }] : []),
  ];
  const laterSteps = steps.slice(1);
  const stepNames = laterSteps.map((_, index) => `s${index + 2}`);
  const stepFlags = laterSteps.map((step, index) => sql`${matcherPredicate(step.matcher)} AS ${raw(stepNames[index]!)}`);
  const overlaps = laterSteps.some((step) => eventNameOf(step.matcher) === eventNameOf(steps[0]!.matcher));
  const firstStep = eventsSource({
    window: query.window,
    columns: [
      raw("e.timestamp AS ts"),
      raw("e.event_id AS event_id"),
      raw("e.session_id AS session_id"),
      ...stepFlags,
      ...credited.map((column) => sql`${dimensionExpr(column.dimension)} AS own_${raw(column.name)}`),
    ],
    where: matcherPredicate(steps[0]!.matcher),
  });
  const base = sql`SELECT * FROM (${firstStep})${otherGroups.length > 0 ? sql` WHERE ${eventSelection(otherGroups, query.window, "")!}` : raw("")}`;
  const starts = creditAndFilter(query, base, {
    attribution: report.attribution,
    lookbackDays: report.lookbackDays,
    credited,
    attributedGroups,
    passthrough: ["pid", "ts", "event_id", ...stepNames],
    convertersOnly: steps[0]!.matcher.kind !== "pageview",
  }, shared);
  const later = { start: query.window.start, end: new Date(query.window.end.getTime() + report.windowMs) };
  const startEvents = overlaps ? shared.share("funnel_starts", starts) : sql`(${starts})`;
  const laterEvents = rowsSource(!overlaps && cannotMatchPageview(laterSteps.map((step) => step.matcher)) ? CONVERSION_EVENTS : EVENTS, {
    window: later,
    columns: [raw("toUInt64(toUnixTimestamp64Milli(e.timestamp)) AS t"), ...stepFlags],
    where: and([
      sql`(${join(laterSteps.map((step) => matcherPredicate(step.matcher)), " OR ")})`,
      overlaps ? sql`e.event_id NOT IN (SELECT event_id FROM ${startEvents})` : undefined,
    ]),
  });
  const rows = sql`SELECT pid, toUInt64(toUnixTimestamp64Milli(ts)) AS t, 1 AS s1, ${raw(stepNames.join(", "))}, ${raw(report.breakdown ? "cr_dim" : "''")} AS v FROM ${startEvents}
UNION ALL
SELECT pid, t, 0 AS s1, ${raw(stepNames.join(", "))}, '' AS v FROM (${laterEvents})`;
  const window = p.uint64(report.windowMs);
  const counts = (level: string) => steps.map((_, index) => `countIf(${level} >= ${index + 1}) AS step_${index}`).join(", ");
  if (!report.breakdown) {
    return tenantQuery(
      query.site,
      sql`SELECT 1 AS is_total, '' AS value, ${raw(counts("level"))} FROM (
  SELECT pid, windowFunnel(${window}, 'strict_increase', 'strict_once')(t, s1, ${raw(stepNames.join(", "))}) AS level FROM (${rows}) GROUP BY pid
)`,
      shared,
    );
  }
  const tuple = ["t", "s1", "v", ...stepNames].join(", ");
  const perPerson = sql`SELECT pid, groupArray((${raw(tuple)})) AS evs, groupUniqArrayIf(v, s1) AS vs FROM (${rows}) GROUP BY pid HAVING notEmpty(vs)`;
  const later_steps = stepNames.map((_, index) => `ev.${index + 4}`).join(", ");
  const perValue = sql`SELECT pid, bv, windowFunnel(${window}, 'strict_increase', 'strict_once')(ev.1, ev.2 AND ev.3 = bv, ${raw(later_steps)}) AS level, minIf(ev.1, ev.2 AND ev.3 = bv) AS t1
FROM (${perPerson}) ARRAY JOIN vs AS bv ARRAY JOIN evs AS ev
GROUP BY pid, bv`;
  const best = sql`SELECT pid, argMax(bv, (level, -toInt64(t1))) AS value, max(level) AS best_level FROM (${perValue}) GROUP BY pid`;
  return tenantQuery(
    query.site,
    sql`SELECT grouping(value) AS is_total, value, ${raw(counts("best_level"))} FROM (${best})
GROUP BY GROUPING SETS ((value), ())
ORDER BY is_total DESC, step_0 DESC, value ASC
LIMIT ${p.uint32(report.breakdown.limit + 1)}`,
    shared,
  );
}

// ---------------------------------------------------------------------------------------------

const VISIT_AGGREGATES = raw("uniqExact(pid) AS visitors, uniqExact(session_id) AS sessions, sum(pageviews) AS pageviews");

function eventNameOf(matcher: Matcher): string {
  return matcher.kind === "event" ? matcher.event : PAGEVIEW_EVENT;
}

function bucketExpr(interval: "day" | "week" | "month", timezone: string): Sql {
  const date = sql`toDate(ts, ${p.string(timezone)})`;
  const start = interval === "day" ? date : interval === "week" ? sql`toMonday(${date})` : sql`toStartOfMonth(${date})`;
  return sql`toString(${start})`;
}

/**
 * Whether the visit rows can come from session_hours with the same answer as from the events: every
 * filter, and a ranking's own dimension unless first touch groups by it, is a column of session_hours
 * (geo filters then select sessions by containment there as on the events), and every local midnight
 * of the window is a whole UTC hour, so no hour row straddles the window's ends or two buckets.
 */
export function readsSessionHours(query: ResolvedQuery): boolean {
  const report = query.report;
  const dimensions = [
    ...query.filters.map((group) => group.dimension),
    ...(report.kind === "ranking" && report.attribution !== "first_touch" ? [report.dimension] : []),
  ];
  return dimensions.every(inSessionHours) && midnightsOnWholeHours(query.window);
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
  const hourly = readsSessionHours(query);
  const source = hourly ? SESSION_HOURS : EVENTS;
  // Session sets over session_hours are read by the visit side only, so there is nothing to share.
  const selection = selectSessions(query.filters, query.window, { firstTouch, source }, hourly ? undefined : shared);
  const dimensionCarries = report.kind === "ranking" && !firstTouch ? carries(report.dimension) : undefined;
  const rows = rowsSource(source, {
    window: query.window,
    columns: [
      ...(wanted.ts ? [raw(`e.${source.time} AS ts`)] : []),
      raw("e.session_id AS session_id"),
      hourly ? raw("e.pageviews AS pageviews") : sql`toUInt64(e.event = ${p.string(PAGEVIEW_EVENT)}) AS pageviews`,
      ...(wanted.value ? [sql`${wanted.value} AS value_text`] : []),
    ],
    where: selection || dimensionCarries ? and([selection?.predicate, dimensionCarries]) : undefined,
  });
  const ftGroups = firstTouch ? query.filters.filter((group) => attributedFilter(group.dimension)) : [];
  if (ftGroups.length === 0) return rows;
  return sql`SELECT r.* FROM (${rows}) AS r
LEFT JOIN (${firstTouchSource(ftGroups.map((group) => firstTouchFieldOf(group.dimension)!))}) AS ft ON ft.pid = r.pid
WHERE ${firstTouchPasses(ftGroups)}`;
}

function firstTouchPasses(groups: readonly FilterGroup[]): Sql {
  return and(groups.map((group) => groupPredicate(group, firstTouchValue(firstTouchFieldOf(group.dimension)!))));
}

/** Under first touch: visit metrics per person, then grouped by the person's first-touch value. */
function firstTouchVisits(query: Query<"ranking">, field: FirstTouchField, shared?: SharedSubqueries): Sql {
  const visits = visitRows(query, {}, shared);
  // A session belongs to one person (persons merge whole browsers), so per-person session counts add up.
  const perPerson = sql`SELECT pid, uniqExact(session_id) AS sessions, sum(pageviews) AS pageviews FROM (${visits}) GROUP BY pid`;
  return sql`SELECT ${firstTouchValue(field)} AS value, count() AS visitors, sum(a.sessions) AS sessions, sum(a.pageviews) AS pageviews
FROM (${perPerson}) AS a
LEFT JOIN (${firstTouchSource([field])}) AS ft ON ft.pid = a.pid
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

function cannotMatchPageview(matchers: readonly Matcher[]): boolean {
  return matchers.every((matcher) => matcher.kind === "event" && matcher.event !== PAGEVIEW_EVENT);
}

/**
 * The window's conversions (goal rows and the earliest row of each order, D6), credited by the
 * model for every attributed filter column and the ranking dimension, kept when their attributed
 * values pass the session-level and geo groups and their session passes the other event-level
 * groups (A10). Undefined when the report asks for no conversion metric.
 */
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
  const inner = rowsSource(cannotMatchPageview(goals.map((goal) => goal.matcher)) ? CONVERSION_EVENTS : EVENTS, {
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
    ],
    where: sql`(${isConversion})`,
  });
  const goalNames = goals.map((_, index) => `g_${index}`);
  const conversionRows = orders && goals.length > 0 ? sql`SELECT * FROM ${shared.share({}, inner)}` : inner;
  const goalRows = sql`SELECT *, 0 AS is_order FROM (${conversionRows})${orders ? raw(" WHERE order_id = ''") : raw("")}`;
  const orderRows = sql`SELECT *, row_number() OVER (PARTITION BY order_id ORDER BY ts, event_id) = 1 AS is_order FROM (${conversionRows}) WHERE order_id != ''`;
  const deduped = !orders ? goalRows : goals.length === 0 ? orderRows : sql`${goalRows} UNION ALL ${orderRows}`;
  const base = sql`SELECT * FROM (${deduped}) WHERE ${and([
    raw(`(${[...goalNames, "is_order"].join(" OR ")})`),
    eventSelection(otherGroups, query.window, "", shared),
  ])}`;

  const passthrough = ["pid", "ts", "session_id", "own_channel", "is_order", "amount", ...goalNames];
  const rows = creditAndFilter(
    query,
    base,
    {
      attribution,
      lookbackDays,
      credited,
      attributedGroups,
      passthrough,
      convertersOnly: !goals.some((goal) => goal.matcher.kind === "pageview"),
    },
    shared,
  );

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
function creditAndFilter(
  query: ResolvedQuery,
  base: Sql,
  options: {
    readonly attribution: "last_non_direct" | "first_touch" | "converting_session";
    readonly lookbackDays: number;
    readonly credited: readonly { readonly name: string; readonly dimension: ResolvedDimension }[];
    readonly attributedGroups: readonly FilterGroup[];
    readonly passthrough: readonly string[];
    readonly convertersOnly: boolean;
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
    });
  } else if (options.attribution === "first_touch") {
    rows = sql`SELECT ${join(
      [
        ...passthrough.map((name) => raw(`c.${name} AS ${name}`)),
        ...credited.map((column) => sql`${firstTouchValue(firstTouchFieldOf(column.dimension)!)} AS cr_${raw(column.name)}`),
        raw("0 AS has_touch"),
      ],
      ", ",
    )}
FROM (${conversions}) AS c
LEFT JOIN (${firstTouchSource(credited.map((column) => firstTouchFieldOf(column.dimension)!), conversions)}) AS ft ON ft.pid = c.pid`;
  } else {
    rows = sql`SELECT ${join(
      [...passthrough.map((name) => raw(name)), ...credited.map((column) => raw(`own_${column.name} AS cr_${column.name}`)), raw("0 AS has_touch")],
      ", ",
    )} FROM (${base})`;
  }
  if (options.attributedGroups.length === 0) return rows;
  return sql`SELECT * FROM (${rows}) WHERE ${and(options.attributedGroups.map((group, index) => groupPredicate(group, raw(`cr_f${index}`))))}`;
}

/** The result columns, named by MetricKey; rates are NULL when visitors are zero (A7). */
function finalMetrics(metrics: readonly ResolvedMetric[]): Sql {
  const goals = goalMetrics(metrics);
  const rate = (numerator: string) => `if(v.visitors = 0, NULL, ${numerator} / v.visitors)`;
  const base: Record<MetricName, string> = {
    visitors: "v.visitors",
    sessions: "v.sessions",
    pageviews: "v.pageviews",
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
