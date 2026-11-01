import { PAGEVIEW_EVENT } from "../../ingest/index.js";
import { METRICS, type MetricName } from "../catalog.js";
import type { MetricKey } from "../model.js";
import type { FilterGroup, ResolvedDimension, ResolvedMetric, ResolvedQuery, ResolvedReport } from "../resolve.js";
import { and, carries, dimensionExpr, groupPredicate, matcherPredicate } from "./predicates.js";
import {
  attributedFilter,
  eventSelection,
  eventsSource,
  firstTouchFieldOf,
  firstTouchSource,
  firstTouchValue,
  lastNonDirectCredit,
  selectSessions,
} from "./source.js";
import { join, p, raw, type Sql, sql, type TenantQuery, tenantQuery } from "./sql.js";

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
  const visits = visitRows(query, [raw("e.timestamp AS ts"), raw("e.session_id AS session_id"), raw("e.event AS event")]);
  const visitSide = sql`SELECT ${bucket} AS bucket, ${VISIT_AGGREGATES} FROM (${visits}) GROUP BY GROUPING SETS ((bucket), ())`;
  const conversions = conversionSide(query, report.metrics, report.attribution, report.lookbackDays, undefined);
  const select = finalMetrics(report.metrics);
  if (!conversions) {
    return tenantQuery(query.site, sql`SELECT v.bucket AS bucket, ${select} FROM (${visitSide}) AS v`);
  }
  const conversionAggregate = sql`SELECT ${bucket} AS bucket, ${conversions.aggregates} FROM (${conversions.rows}) GROUP BY GROUPING SETS ((bucket), ())`;
  return tenantQuery(
    query.site,
    sql`SELECT bucket, ${select} FROM (${visitSide}) AS v FULL OUTER JOIN (${conversionAggregate}) AS c USING (bucket)`,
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
  const visitSide =
    report.attribution === "first_touch"
      ? firstTouchVisits(query, firstTouchValue(firstTouchFieldOf(dimension)!))
      : sql`SELECT value_text AS value, ${VISIT_AGGREGATES} FROM (${visitRows(query, [
          raw("e.session_id AS session_id"),
          raw("e.event AS event"),
          sql`${dimensionExpr(dimension)} AS value_text`,
        ])}) GROUP BY value`;
  const conversions = conversionSide(query, report.metrics, report.attribution, report.lookbackDays, dimension);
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
  );
}

export type FunnelRow = Readonly<Record<`step_${number}`, string>> & { readonly value: string };

/** D19 person-based funnel; lands in phase 4. */
export function compileFunnel(query: Query<"funnel">): TenantQuery<FunnelRow> {
  void query;
  throw new Error("Funnels land in phase 4");
}

// ---------------------------------------------------------------------------------------------

const VISIT_AGGREGATES = sql`uniqExact(pid) AS visitors, uniqExact(session_id) AS sessions, countIf(event = ${p.string(PAGEVIEW_EVENT)}) AS pageviews`;

function bucketExpr(interval: "day" | "week" | "month", timezone: string): Sql {
  const date = sql`toDate(ts, ${p.string(timezone)})`;
  const start = interval === "day" ? date : interval === "week" ? sql`toMonday(${date})` : sql`toStartOfMonth(${date})`;
  return sql`toString(${start})`;
}

/**
 * The selected sessions' rows in the window (D18, D41). Under first touch, persons are selected by
 * their first-touch values for the attributed groups, so those rows join `firstTouchSource`.
 */
function visitRows(query: ResolvedQuery, columns: readonly Sql[]): Sql {
  const report = query.report;
  const firstTouch = report.kind !== "funnel" && report.attribution === "first_touch";
  const selection = selectSessions(query.filters, query.window, { firstTouch });
  const dimensionCarries = report.kind === "ranking" && !firstTouch ? carries(report.dimension) : undefined;
  const rows = eventsSource({
    window: query.window,
    columns,
    where: selection || dimensionCarries ? and([selection?.predicate, dimensionCarries]) : undefined,
  });
  const ftGroups = firstTouch ? query.filters.filter((group) => attributedFilter(group.dimension)) : [];
  if (ftGroups.length === 0) return rows;
  return sql`SELECT r.* FROM (${rows}) AS r
LEFT JOIN (${firstTouchSource(sql`SELECT pid FROM (${rows})`)}) AS ft ON ft.pid = r.pid
WHERE ${firstTouchPasses(ftGroups)}`;
}

function firstTouchPasses(groups: readonly FilterGroup[]): Sql {
  return and(groups.map((group) => groupPredicate(group, firstTouchValue(firstTouchFieldOf(group.dimension)!))));
}

/** Under first touch: visit metrics per person, then grouped by the person's first-touch value. */
function firstTouchVisits(query: Query<"ranking">, value: Sql): Sql {
  const perPerson = sql`SELECT pid, uniqExactState(session_id) AS sessions_state, countIf(event = ${p.string(PAGEVIEW_EVENT)}) AS pageviews
FROM (${visitRows(query, [raw("e.session_id AS session_id"), raw("e.event AS event")])}) GROUP BY pid`;
  return sql`SELECT ${value} AS value, uniqExact(a.pid) AS visitors, uniqExactMerge(a.sessions_state) AS sessions, sum(a.pageviews) AS pageviews
FROM (${perPerson}) AS a
LEFT JOIN (${firstTouchSource(sql`SELECT pid FROM (${perPerson})`)}) AS ft ON ft.pid = a.pid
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
  const inner = eventsSource({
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
  const deduped = sql`SELECT *, ${raw(
    orders ? "order_id != '' AND row_number() OVER (PARTITION BY order_id ORDER BY ts, event_id) = 1" : "0",
  )} AS is_order FROM (${inner})`;
  const base = sql`SELECT * FROM (${deduped}) WHERE ${and([
    raw(`(${[...goalNames, "is_order"].join(" OR ")})`),
    eventSelection(otherGroups, query.window, ""),
  ])}`;

  const passthrough = ["pid", "ts", "session_id", "own_channel", "is_order", "amount", ...goalNames];
  let rows: Sql;
  if (attribution === "last_non_direct") {
    rows = lastNonDirectCredit({
      window: query.window,
      lookbackDays,
      conversions: base,
      columns: credited.map((column) => ({ name: column.name, expr: dimensionExpr(column.dimension) })),
      passthrough,
      convertersOnly: !goals.some((goal) => goal.matcher.kind === "pageview"),
    });
  } else if (attribution === "first_touch") {
    rows = sql`SELECT ${join(
      [
        ...passthrough.map((name) => raw(`c.${name} AS ${name}`)),
        ...credited.map((column) => sql`${firstTouchValue(firstTouchFieldOf(column.dimension)!)} AS cr_${raw(column.name)}`),
        raw("0 AS has_touch"),
      ],
      ", ",
    )}
FROM (${base}) AS c
LEFT JOIN (${firstTouchSource(sql`SELECT pid FROM (${base})`)}) AS ft ON ft.pid = c.pid`;
  } else {
    rows = sql`SELECT ${join(
      [...passthrough.map((name) => raw(name)), ...credited.map((column) => raw(`own_${column.name} AS cr_${column.name}`)), raw("0 AS has_touch")],
      ", ",
    )} FROM (${base})`;
  }
  if (attributedGroups.length > 0) {
    rows = sql`SELECT * FROM (${rows}) WHERE ${and(attributedGroups.map((group, index) => groupPredicate(group, raw(`cr_f${index}`))))}`;
  }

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
