import type { ResolvedQuery, ResolvedReport } from "../resolve.js";
import { matcherPredicate } from "./predicates.js";
import { eventsSource, firstTouchSource, lastNonDirectCredit, selectSessions } from "./source.js";
import { type TenantQuery, tenantQuery } from "./sql.js";

type Report<K extends ResolvedReport["kind"]> = Extract<ResolvedReport, { kind: K }>;
type Query<K extends ResolvedReport["kind"]> = ResolvedQuery & { readonly report: Report<K> };

/** Metric values by MetricKey, as ClickHouse returns them (UInt64 counts arrive as strings). */
export type MetricRow = Readonly<Record<string, string | number | null>>;

export type TrendRow = MetricRow & { readonly bucket: string; readonly is_total: 0 | 1 };

/**
 * One scan for totals and the series: `GROUP BY bucket WITH TOTALS`, so uniqExact totals are true
 * totals (not sums of buckets) without a second query (prototype section 9.2). Buckets cut in the
 * site's timezone (D13): toStartOfInterval(timestamp, <interval>, {tz}).
 *
 * Per row: pid via eventsSource; flags per goal (matcherPredicate) and `order_id != ''`.
 * visitors = uniqExact(pid); sessions = uniqExact(session_id); pageviews = countIf(event = $pageview)
 * goal k conversions = uniqExactIf(pid, g_k); rate = conversions / nullIf(visitors, 0)
 * orders/revenue: dedupe by order_id keeping the earliest event (D6), via
 *   groupArrayIf((order_id, timestamp, revenue * tallyo_fx(currency, {currency}, toDate(timestamp))), is_order) -> arraySort -> first per order_id
 * paying_visitors = uniqExactIf(pid, is_order); revenue_rate = paying / visitors;
 * revenue_per_visitor = revenue / visitors (D10).
 *
 * Without session-level or geo filter groups the model changes nothing (totals never depend on
 * it). With them (A10), visit metrics count the selected sessions and conversion metrics count
 * the conversions whose attributed values pass those groups, so the view equals the matching
 * ranking row: one window scan reads the rows of selected sessions and the conversion rows
 * together (`sm OR is_conversion`), each conversion gets its attributed values for every filtered
 * session-level and geo column (its own row, `lastNonDirectCredit`, or the first-touch tuple), and
 * a conversion counts only when they pass (prototype section 11, the filtered overview shape).
 */
export function compileTrend(query: Query<"trend">): TenantQuery<TrendRow> {
  void query;
  void lastNonDirectCredit;
  void eventsSource;
  void selectSessions;
  void matcherPredicate;
  void tenantQuery;
  throw new Error("not implemented");
}

export type RankingRow = MetricRow & { readonly value: string; readonly total_values: string };

/**
 * Ranking by any dimension under the query's attribution. One query per request. The value a
 * conversion is credited to always comes from one events row; the model picks the row, the
 * dimension picks the column (catalog.ts), so geo, page and property dimensions take the same
 * three shapes as channel (prototype C3 q3-q8, section 11 for last_non_direct):
 *
 * converting_session (q3/q6): one scan of the selected sessions, GROUP BY the dimension column of
 *   each row; visit metrics and conversion metrics side by side. For a session dimension the
 *   conversion row's value is the session's value; for an event dimension it is the value on the
 *   conversion event (the page it fired on, the geo it was sent from).
 *
 * last_non_direct (q4/q7, prototype section 11): two parts joined on the value.
 *   u: visit metrics per value over the selected sessions in the window.
 *   c: the counted conversions in the window (pid, ts, kind, order_id, revenue * tallyo_fx(currency,
 *      {currency}, toDate(ts)), own value), each credited by `lastNonDirectCredit` (the touch's
 *      value within the 90-day per-conversion lookback, else its own), kept when its attributed
 *      values pass the session-level and geo filters (A10), then aggregated per value.
 *   The same rows give `meta.direct`: countIf(no touch AND own channel = Direct) and
 *   countIf(touch AND own channel = Direct), each over count() (D49's Direct share line).
 *
 * first_touch (q5/q8): per person in the window (pid, goal flags, orders), joined to
 *   firstTouchSource(pids of that set) on pid, reading the dimension's `firstTouch` field; visit
 *   metrics grouped by first-touch value too, so visitors add up to the total. Rejected at the
 *   boundary for dimensions without a `firstTouch` field.
 *
 * Sorted by the requested metric, `LIMIT limit + 1` to report `truncated`; ties broken by value.
 */
export function compileRanking(query: Query<"ranking">): TenantQuery<RankingRow> {
  void query;
  void firstTouchSource;
  throw new Error("not implemented");
}

export type FunnelRow = Readonly<Record<`step_${number}`, string>> & { readonly value: string };

/**
 * D19 person-based funnel (prototype q10), steps from `matcherPredicate`, step 1 in the window and
 * later steps up to window.end + windowMs:
 *   windowFunnel(windowMs, 'strict_once')(t, s1 AND s1_selected, s2, ..., sn) per person
 * `strict_once` so one event cannot satisfy two consecutive identical steps (A9 repeated steps).
 * Filters select step 1's session: s1_selected is the selection predicate on the step-1 event.
 * Window: the funnel's own, 30 days unless it sets one (D54).
 * Breakdown by any dimension: each step-1 event carries the value its attribution credits (the
 * step-1 row itself, `lastNonDirectCredit` with the step-1 event as the conversion, or the
 * person's first touch), read from the dimension's column exactly as compileRanking does; a
 * person is counted once, under the value of the attempt that got furthest, earliest on ties:
 * argMax(value, (level, -t1)). Without a breakdown the query returns one row with value ''.
 */
export function compileFunnel(query: Query<"funnel">): TenantQuery<FunnelRow> {
  void query;
  throw new Error("not implemented");
}
