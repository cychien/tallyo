import type { MetricKey } from "../../../analytics/index.js";
import { messages } from "../../i18n/index.js";
import type { MetricChoice } from "../report/metric-picker.js";
import { metricLabel } from "../report/metrics.js";

const m = messages({
  "zh-TW": {
    visitors: "不重複訪客",
    revenue: "營收",
    paying: "付費數",
    rate: "付費轉換率",
    perVisitor: "每位訪客營收",
    payingHint: "付費的不重複訪客",
    rateHint: "付費訪客 ÷ 不重複訪客",
    deletedGoal: "已刪除的目標",
    visitorsShort: "訪客",
  },
  en: {
    visitors: "Unique visitors",
    revenue: "Revenue",
    paying: "Purchases",
    rate: "Purchase rate",
    perVisitor: "Revenue per visitor",
    payingHint: "Unique visitors who paid",
    rateHint: "Paying visitors ÷ unique visitors",
    deletedGoal: "Deleted goal",
    visitorsShort: "Visitors",
  },
});

export const KPI_METRICS = ["visitors", "revenue", "paying_visitors", "revenue_rate", "revenue_per_visitor"] as const satisfies readonly MetricKey[];
type KpiMetric = (typeof KPI_METRICS)[number];

const KPI_LABELS: Readonly<Record<KpiMetric, string>> = {
  visitors: m("visitors"),
  revenue: m("revenue"),
  paying_visitors: m("paying"),
  revenue_rate: m("rate"),
  revenue_per_visitor: m("perVisitor"),
};

export const KPI_HINTS: Readonly<Partial<Record<KpiMetric, string>>> = {
  paying_visitors: m("payingHint"),
  revenue_rate: m("rateHint"),
};

export function goalMetric(goalId: string): MetricKey {
  return `goal:${goalId}:conversions` as MetricKey;
}

/** What the overview calls a metric: its own KPI names, a goal by its name. */
export function overviewLabel(key: MetricKey, goalNames: ReadonlyMap<string, string>): string {
  if (key in KPI_LABELS) return KPI_LABELS[key as KpiMetric];
  const goal = /^goal:([^:]+):conversions$/.exec(key);
  if (goal) return goalNames.get(goal[1]!) ?? m("deletedGoal");
  return metricLabel(key, { goalNames });
}

export const SOURCE_METRICS: readonly MetricChoice[] = [
  { key: "visitors", label: m("visitorsShort") },
  { key: "revenue", label: m("revenue") },
  { key: "paying_visitors", label: m("paying") },
  { key: "revenue_rate", label: m("rate") },
];

/** The additive count a metric's shares are taken of: a rate's numerator, an average's total. */
export function shareBasis(key: MetricKey): MetricKey {
  if (key === "revenue_rate") return "paying_visitors";
  if (key === "revenue_per_visitor") return "revenue";
  if (key.endsWith(":rate")) return key.replace(/:rate$/, ":conversions") as MetricKey;
  return key;
}
