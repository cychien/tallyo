import type { MetricKey, MetricName, MetricRef, MetricValues } from "../../../analytics/index.js";
import type { GoalSummary } from "../../../actions/goals.js";
import { chinese, messages } from "../../i18n/index.js";
import { isRate, metricLabel } from "../report/metrics.js";

const m = messages({
  "zh-TW": { deletedGoal: "已刪除的目標", share: "佔{what}", shareAll: "佔全部{what}", conversions: "轉換", triggers: "觸發" },
  "zh-CN": { deletedGoal: "已删除的目标", share: "占{what}", shareAll: "占全部{what}", conversions: "转化", triggers: "触发" },
  en: { deletedGoal: "Deleted goal", share: "% of {what}", shareAll: "% of all {what}", conversions: "conversions", triggers: "triggers" },
});

/** What a bar card can rank by: counts, money, the paying and bounce rates, then each goal's conversions. */
export const RANKING_METRICS = ["sessions", "visitors", "revenue", "paying_visitors", "revenue_rate", "bounce_rate"] as const satisfies readonly MetricName[];
/** The heatmap averages hours, so it offers what adds up across hours: no rates. */
export const HEATMAP_METRICS = ["sessions", "visitors", "revenue", "paying_visitors"] as const satisfies readonly MetricName[];
export const EVENT_METRICS = ["visitors", "events"] as const satisfies readonly MetricName[];
/** Every count the shares divide by, fetched once as the page's totals. */
export const TOTAL_METRICS = ["visitors", "sessions", "pageviews", "events", "revenue", "paying_visitors"] as const satisfies readonly MetricName[];
/** What a row's tooltip adds beside the ranked metric on the acquisition and geo cards. */
export const REVENUE_DETAIL = ["sessions", "visitors", "revenue", "revenue_per_visitor", "revenue_rate"] as const satisfies readonly MetricName[];

const GOAL_KEY = /^goal:([^:]+):(conversions|rate)$/;

export function goalConversions(goalId: string): MetricKey {
  return `goal:${goalId}:conversions` as MetricKey;
}

export function goalIdOf(key: MetricKey): string | null {
  return GOAL_KEY.exec(key)?.[1] ?? null;
}

export function metricRef(key: MetricKey): MetricRef {
  const goal = GOAL_KEY.exec(key);
  return goal ? ({ goal: goal[1], measure: goal[2] } as MetricRef) : (key as MetricName);
}

export function metricKeyOf(ref: string | { readonly goal: string; readonly measure: string }): MetricKey {
  return typeof ref === "string" ? (ref as MetricKey) : (`goal:${ref.goal}:${ref.measure}` as MetricKey);
}

/** The menu's choices: the base metrics, then a conversions entry per goal when `withGoals`. */
export function metricChoices(base: readonly MetricName[], goals: readonly GoalSummary[], withGoals: boolean): readonly MetricKey[] {
  return [...base, ...(withGoals ? goals.map((goal) => goalConversions(goal.id)) : [])];
}

/** A picked metric that is no longer offered (a deleted goal) falls back to the first choice. */
export function validMetric(key: string, choices: readonly MetricKey[]): MetricKey {
  return choices.includes(key as MetricKey) ? (key as MetricKey) : choices[0]!;
}

export function labelOf(key: MetricKey, goals: readonly GoalSummary[]): string {
  const goalId = goalIdOf(key);
  if (goalId) return goals.find((goal) => goal.id === goalId)?.name ?? m("deletedGoal");
  return metricLabel(key);
}

/**
 * What a row's share divides by, or null when a share means nothing (rates). Visitors can sit
 * under several values, so 佔訪客 shares need not add up to 100%. Event counts exclude pageviews,
 * since the event list leaves them out.
 */
export function shareBase(key: MetricKey, totals: MetricValues | undefined): number | null {
  if (!totals || !hasShare(key)) return null;
  const total = key === "events" ? (totals.events ?? 0) - (totals.pageviews ?? 0) : totals[key];
  return typeof total === "number" && total > 0 ? total : null;
}

export function hasShare(key: MetricKey): boolean {
  return !isRate(key) && key !== "revenue_per_visitor";
}

function shareOf(key: MetricKey, goals: readonly GoalSummary[]): string {
  if (goalIdOf(key)) return m("conversions");
  if (key === "events") return m("triggers");
  const label = labelOf(key, goals);
  return chinese ? label : label.toLowerCase();
}

export function shareHeader(key: MetricKey, goals: readonly GoalSummary[]): string {
  return m("share", { what: shareOf(key, goals) });
}

export function shareOfAllHeader(key: MetricKey, goals: readonly GoalSummary[]): string {
  return m("shareAll", { what: shareOf(key, goals) });
}

export function uniqueMetrics(keys: readonly MetricKey[]): MetricKey[] {
  return [...new Set(keys)];
}
