import type { MetricKey } from "../../../analytics/index.js";
import { messages } from "../../i18n/index.js";
import type { MetricChoice } from "../report/metric-picker.js";
import { metricLabel } from "../report/metrics.js";

const m = messages({
  "zh-TW": {
    pageviews: "瀏覽次數",
    visitors: "不重複訪客",
    revenue: "營收",
    paying: "付費數",
    rate: "付費轉換率",
    perVisitor: "每位訪客營收",
    bounce: "跳出率",
    payingHint: "付費的不重複訪客",
    rateHint: "付費訪客 ÷ 不重複訪客",
    bounceHint: "進站後沒有再觸發任何事件就離開的工作階段 ÷ 工作階段",
    deletedGoal: "已刪除的目標",
    visitorsShort: "訪客",
    pageviewsHint: "真人瀏覽的頁面數，機房與機器人流量不計",
  },
  "zh-CN": {
    pageviews: "浏览量",
    visitors: "独立访客",
    revenue: "收入",
    paying: "付费数",
    rate: "付费转化率",
    perVisitor: "每位访客收入",
    bounce: "跳出率",
    payingHint: "付费的独立访客",
    rateHint: "付费访客 ÷ 独立访客",
    bounceHint: "进入后没有再触发任何事件就离开的会话 ÷ 会话",
    deletedGoal: "已删除的目标",
    visitorsShort: "访客",
    pageviewsHint: "真人浏览的页面数，不计机房与机器人流量",
  },
  en: {
    pageviews: "Pageviews",
    visitors: "Unique visitors",
    revenue: "Revenue",
    paying: "Purchases",
    rate: "Purchase rate",
    perVisitor: "Revenue per visitor",
    bounce: "Bounce rate",
    payingHint: "Unique visitors who paid",
    rateHint: "Paying visitors ÷ unique visitors",
    bounceHint: "Sessions that ended with no event after the first ÷ sessions",
    deletedGoal: "Deleted goal",
    visitorsShort: "Visitors",
    pageviewsHint: "Pages viewed by people; datacenter and bot traffic is left out",
  },
});

export const KPI_METRICS = ["pageviews", "visitors", "revenue", "paying_visitors", "revenue_rate", "revenue_per_visitor", "bounce_rate"] as const satisfies readonly MetricKey[];
type KpiMetric = (typeof KPI_METRICS)[number];

const KPI_LABELS: Readonly<Record<KpiMetric, string>> = {
  pageviews: m("pageviews"),
  visitors: m("visitors"),
  revenue: m("revenue"),
  paying_visitors: m("paying"),
  revenue_rate: m("rate"),
  revenue_per_visitor: m("perVisitor"),
  bounce_rate: m("bounce"),
};

export const KPI_HINTS: Readonly<Partial<Record<KpiMetric, string>>> = {
  pageviews: m("pageviewsHint"),
  paying_visitors: m("payingHint"),
  revenue_rate: m("rateHint"),
  bounce_rate: m("bounceHint"),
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
  { key: "pageviews", label: m("pageviews") },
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
