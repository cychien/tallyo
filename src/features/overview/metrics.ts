import type { MetricKey } from "../../../analytics/index.js";
import type { MetricChoice } from "../report/metric-picker.js";
import { metricLabel } from "../report/metrics.js";

export const KPI_METRICS = ["visitors", "revenue", "paying_visitors", "revenue_rate", "revenue_per_visitor"] as const satisfies readonly MetricKey[];
type KpiMetric = (typeof KPI_METRICS)[number];

const KPI_LABELS: Readonly<Record<KpiMetric, string>> = {
  visitors: "不重複訪客",
  revenue: "營收",
  paying_visitors: "付費數",
  revenue_rate: "付費轉換率",
  revenue_per_visitor: "每位訪客營收",
};

export const KPI_HINTS: Readonly<Partial<Record<KpiMetric, string>>> = {
  paying_visitors: "付費的不重複訪客",
  revenue_rate: "付費訪客 ÷ 不重複訪客",
};

export function goalMetric(goalId: string): MetricKey {
  return `goal:${goalId}:conversions` as MetricKey;
}

/** What the overview calls a metric: its own KPI names, a goal by its name. */
export function overviewLabel(key: MetricKey, goalNames: ReadonlyMap<string, string>): string {
  if (key in KPI_LABELS) return KPI_LABELS[key as KpiMetric];
  const goal = /^goal:([^:]+):conversions$/.exec(key);
  if (goal) return goalNames.get(goal[1]!) ?? "已刪除的目標";
  return metricLabel(key, { goalNames });
}

export const SOURCE_METRICS: readonly MetricChoice[] = [
  { key: "visitors", label: "訪客" },
  { key: "revenue", label: "營收" },
  { key: "paying_visitors", label: "付費數" },
  { key: "revenue_rate", label: "付費轉換率" },
];

/** The additive count a metric's shares are taken of: a rate's numerator, an average's total. */
export function shareBasis(key: MetricKey): MetricKey {
  if (key === "revenue_rate") return "paying_visitors";
  if (key === "revenue_per_visitor") return "revenue";
  if (key.endsWith(":rate")) return key.replace(/:rate$/, ":conversions") as MetricKey;
  return key;
}
