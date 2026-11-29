import type { Interval, MetricKey, MetricName, RankingResult, TrendResult } from "../../../analytics/index.js";
import { messages } from "../../i18n/index.js";
import { changeOf } from "../../lib/format.js";
import { changeKind, isRate, type MetricLabelContext, metricLabel } from "../report/metrics.js";
import { customDays, intervalOf, type RangeKey, type ReportSearch } from "../report/search.js";

const m = messages({ "zh-TW": { change: "較前期", share: "佔比" }, "zh-CN": { change: "较前期", share: "占比" }, en: { change: "vs previous", share: "Share" } });

/** Below this many visitors a source's rates swing on a handful of people. */
export const FEW_VISITORS = 30;
export const PAGE_SIZE = 10;
export const RANKING_LIMIT = 500;

/** Metrics every row carries, so switching columns never refetches. */
export const COLUMN_METRICS = ["pageviews", "visitors", "orders", "revenue", "paying_visitors", "revenue_rate", "revenue_per_visitor", "bounce_rate"] as const satisfies readonly MetricName[];
export type ColumnMetric = (typeof COLUMN_METRICS)[number];
/** A goal's completions as a column of its own, picked like any other and sortable. */
export type GoalColumn = Extract<MetricKey, `goal:${string}:conversions`>;
export type ColumnKey = ColumnMetric | "change" | "share" | GoalColumn;
export const COLUMN_ORDER: readonly ColumnKey[] = ["pageviews", "visitors", "change", "share", "revenue_rate", "bounce_rate", "orders", "revenue", "paying_visitors", "revenue_per_visitor"];
export const DEFAULT_COLUMNS: readonly ColumnKey[] = ["pageviews", "visitors", "change", "share", "revenue_rate", "bounce_rate"];

export const BASE_METRICS = ["revenue", "pageviews", "visitors", "paying_visitors", "revenue_rate"] as const satisfies readonly MetricName[];

export function metricOptions(pinnedGoals: readonly string[], labels: MetricLabelContext): readonly { readonly value: MetricKey; readonly label: string }[] {
  const keys: MetricKey[] = [...BASE_METRICS, ...pinnedGoals.flatMap((goal): MetricKey[] => [`goal:${goal}:conversions` as MetricKey, `goal:${goal}:rate` as MetricKey])];
  return keys.map((key) => ({ value: key, label: metricLabel(key, labels) }));
}

/** Shares of a total only add up for counts and money. */
export function isAdditive(key: MetricKey): boolean {
  return !isRate(key);
}

export function goalColumnOf(goalId: string): GoalColumn {
  return `goal:${goalId}:conversions` as GoalColumn;
}

export function isGoalColumn(column: string): column is GoalColumn {
  return /^goal:[^:]+:conversions$/.test(column);
}

/** The columns shown: the picked ones of COLUMN_ORDER, then the picked goals in the site's order, never the ranked metric twice. */
export function columnsFor(metric: MetricKey, picked: readonly ColumnKey[], compare: boolean, goals: readonly GoalColumn[] = []): readonly ColumnKey[] {
  return [...COLUMN_ORDER, ...goals].filter((column) => picked.includes(column) && column !== metric && (column !== "change" || compare) && (column !== "share" || isAdditive(metric)));
}

export function columnLabel(column: ColumnKey, labels?: MetricLabelContext): string {
  if (column === "change") return m("change");
  if (column === "share") return m("share");
  return metricLabel(column, labels);
}

export interface SourceRow {
  readonly source: string;
  readonly values: RankingResult["rows"][number]["values"];
  readonly visitors: number;
  readonly value: number | null;
  readonly change: number | null;
  readonly share: number | null;
  readonly few: boolean;
}

export function sourceRows(current: RankingResult | undefined, previous: RankingResult | undefined, metric: MetricKey, total: number | null | undefined): readonly SourceRow[] {
  if (!current) return [];
  const before = new Map(previous?.rows.map((row) => [row.value, row.values[metric]]));
  return current.rows.map((row) => {
    const visitors = row.values.visitors ?? 0;
    const value = row.values[metric] ?? null;
    return {
      source: row.value,
      values: row.values,
      visitors,
      value,
      change: previous ? changeOf(value, before.get(row.value) ?? (isRate(metric) || previous.truncated ? null : 0), changeKind(metric)) : null,
      share: isAdditive(metric) && value !== null && total ? value / total : null,
      few: visitors < FEW_VISITORS,
    };
  });
}

/**
 * The rows with any checked value the ranking left out appended at zero, so a value opened from a
 * link (a short link nobody visited yet) is listed and checked. A truncated ranking may only have
 * cut it off, so nothing is added to one.
 */
export function withChecked(rows: readonly SourceRow[], checked: readonly string[], truncated: boolean, metric: MetricKey): readonly SourceRow[] {
  if (truncated) return rows;
  const missing = checked.filter((value) => !rows.some((row) => row.source === value));
  const none = isRate(metric) ? null : 0;
  return [...rows, ...missing.map((source) => ({ source, values: { visitors: 0 }, visitors: 0, value: none, change: null, share: isAdditive(metric) ? 0 : null, few: true }))];
}

/**
 * The best of several values as it reads on screen, or null when they all read the same: values
 * shown alike (0.0% and 0.04%) tie, so none of them is singled out over the others.
 */
export function leadingText(values: readonly (number | null)[], format: (value: number) => string, lowerIsBetter: boolean): string | null {
  const known = values.filter((value): value is number => value !== null);
  if (known.length < 2 || new Set(known.map(format)).size < 2) return null;
  return format(lowerIsBetter ? Math.min(...known) : Math.max(...known));
}

/** The whole site's totals as a row to read the others against, with its change on the period before. */
export function totalsRow(current: TrendResult | undefined, previous: TrendResult | undefined, metric: MetricKey): Pick<SourceRow, "values" | "value" | "change"> | undefined {
  if (!current) return undefined;
  const value = current.totals[metric] ?? null;
  return { values: current.totals, value, change: previous ? changeOf(value, previous.totals[metric] ?? null, changeKind(metric)) : null };
}

export type SortKey = ColumnMetric | MetricKey | "change";

export function sortRows(rows: readonly SourceRow[], sort: SortKey, order: "asc" | "desc"): readonly SourceRow[] {
  const valueOf = (row: SourceRow): number | null => (sort === "change" ? row.change : (row.values[sort as MetricKey] ?? null));
  const direction = order === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = valueOf(a);
    const y = valueOf(b);
    if (x === y) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return (x - y) * direction;
  });
}

/** Weekly points read best when comparing a month or a quarter of several sources. */
const COMPARE_INTERVALS: Partial<Record<RangeKey, Interval>> = { "30d": "week", this_month: "week", last_month: "week", "90d": "week" };

export function trendInterval(search: Pick<ReportSearch, "range">): Interval {
  const days = customDays(search.range);
  if (days !== null) return days >= 28 && days <= 92 ? "week" : intervalOf(search);
  return COMPARE_INTERVALS[search.range as RangeKey] ?? intervalOf(search);
}
