import type { MetricKey, QueryInput } from "../../../analytics/index.js";
import { messages, t } from "../../i18n/index.js";
import { formatCompact, formatCompactMoney, formatMoney, formatNumber, formatPercent } from "../../lib/format.js";

const m = messages({ "zh-TW": { deletedGoal: "已刪除的目標" }, "zh-CN": { deletedGoal: "已删除的目标" }, en: { deletedGoal: "Deleted goal" } });

export interface MetricLabelContext {
  readonly goalNames: ReadonlyMap<string, string>;
}

export function metricLabel(key: MetricKey, context?: MetricLabelContext): string {
  const goal = /^goal:([^:]+):(conversions|rate)$/.exec(key);
  if (goal) return t(`goal.${goal[2]}`, { name: context?.goalNames.get(goal[1]!) ?? m("deletedGoal") });
  return t(`metric.${key}`);
}

export function isMoney(key: MetricKey): boolean {
  return key === "revenue" || key === "revenue_per_visitor";
}

export function isRate(key: MetricKey): boolean {
  return key === "revenue_rate" || key === "bounce_rate" || key.endsWith(":rate");
}

/** A metric whose rise is bad news, so its change reads the other way round. */
export function lowerIsBetter(key: MetricKey): boolean {
  return key === "bounce_rate";
}

/** Conversion rates are small, so they show two decimals; a bounce rate is a large share and shows one. */
function rateDigits(key: MetricKey): number {
  return key === "bounce_rate" ? 1 : 2;
}

export function formatMetric(key: MetricKey, value: number | null | undefined, currency: string): string {
  if (isMoney(key)) return formatMoney(value, currency);
  if (isRate(key)) return formatPercent(value, rateDigits(key));
  return formatNumber(value);
}

/** A chart axis tick for a metric. */
export function formatMetricAxis(key: MetricKey, value: number, currency: string): string {
  if (isMoney(key)) return formatCompactMoney(value, currency);
  if (isRate(key)) return formatPercent(value, 1);
  return formatCompact(value);
}

/** Rates change in percentage points; counts and money in percent. */
export function changeKind(key: MetricKey): "relative" | "points" {
  return isRate(key) ? "points" : "relative";
}

type MetricInput = Extract<QueryInput["report"], { kind: "trend" }>["metrics"][number];

/** The query input naming a result key: `goal:goal_x:rate` → `{ goal, measure: "rate" }`. */
export function metricRefOf(key: MetricKey): MetricInput {
  const goal = /^goal:([^:]+):(conversions|rate)$/.exec(key);
  return goal ? ({ goal: goal[1]!, measure: goal[2] as "conversions" | "rate" } as MetricInput) : (key as MetricInput);
}
