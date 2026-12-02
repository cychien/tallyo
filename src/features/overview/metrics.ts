import type { MetricKey } from "../../../analytics/index.js";
import { messages } from "../../i18n/index.js";
import type { MetricChoice } from "../report/metric-picker.js";
import { metricLabel } from "../report/metrics.js";

const m = messages({
  "zh-TW": {
    sessions: "造訪次數",
    visitors: "不重複訪客",
    revenue: "營收",
    paying: "付費數",
    rate: "付費轉換率",
    perVisitor: "每位訪客營收",
    bounce: "跳出率",
    visitorsHint: "期間內造訪網站的人數，同一人登入後跨裝置只算一位；機房與機器人流量不計",
    payingHint: "期間內至少付費一次的不重複訪客",
    rateHint: "付費訪客 ÷ 不重複訪客",
    bounceHint: "進站後沒有再觸發任何事件就離開的工作階段 ÷ 工作階段",
    deletedGoal: "已刪除的目標",
    visitorsShort: "訪客",
    sessionsHint: "期間內來站的次數，離開超過 30 分鐘再回來算新的一次；機房與機器人流量不計",
  },
  "zh-CN": {
    sessions: "访问次数",
    visitors: "独立访客",
    revenue: "收入",
    paying: "付费数",
    rate: "付费转化率",
    perVisitor: "每位访客收入",
    bounce: "跳出率",
    visitorsHint: "期间内访问网站的人数，同一人登录后跨设备只算一位；不计机房与机器人流量",
    payingHint: "期间内至少付费一次的独立访客",
    rateHint: "付费访客 ÷ 独立访客",
    bounceHint: "进入后没有再触发任何事件就离开的会话 ÷ 会话",
    deletedGoal: "已删除的目标",
    visitorsShort: "访客",
    sessionsHint: "期间内来访的次数，离开超过 30 分钟再回来算新的一次；不计机房与机器人流量",
  },
  en: {
    sessions: "Visits",
    visitors: "Unique visitors",
    revenue: "Revenue",
    paying: "Purchases",
    rate: "Purchase rate",
    perVisitor: "Revenue per visitor",
    bounce: "Bounce rate",
    visitorsHint: "People who visited in the period, a signed-in person counted once across devices; datacenter and bot traffic is left out",
    payingHint: "Unique visitors who paid at least once in the period",
    rateHint: "Paying visitors ÷ unique visitors",
    bounceHint: "Sessions that ended with no event after the first ÷ sessions",
    deletedGoal: "Deleted goal",
    visitorsShort: "Visitors",
    sessionsHint: "Times people came to the site, a return after more than 30 minutes away counting as a new visit; datacenter and bot traffic is left out",
  },
});

export const KPI_METRICS = ["sessions", "visitors", "revenue", "paying_visitors", "revenue_rate", "revenue_per_visitor", "bounce_rate"] as const satisfies readonly MetricKey[];
type KpiMetric = (typeof KPI_METRICS)[number];

const KPI_LABELS: Readonly<Record<KpiMetric, string>> = {
  sessions: m("sessions"),
  visitors: m("visitors"),
  revenue: m("revenue"),
  paying_visitors: m("paying"),
  revenue_rate: m("rate"),
  revenue_per_visitor: m("perVisitor"),
  bounce_rate: m("bounce"),
};

export const KPI_HINTS: Readonly<Partial<Record<KpiMetric, string>>> = {
  sessions: m("sessionsHint"),
  visitors: m("visitorsHint"),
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
  { key: "visitors", label: m("visitorsShort") },
  { key: "revenue", label: m("revenue") },
];

const GOAL_CONVERSIONS = /^goal:([^:]+):conversions$/;

/**
 * The sources card's columns, for deciding where to put effort: how many people a source brings,
 * then what they are worth. Revenue and revenue per visitor when the site sells, a goal's
 * completions and rate when ranked by one or when it does not, else the bounce rate.
 */
export function sourceColumns(sort: MetricKey, options: { readonly hasRevenue: boolean; readonly goalId: string | undefined }): readonly MetricKey[] {
  const sells = options.hasRevenue || sort === "revenue";
  const goalId = GOAL_CONVERSIONS.exec(sort)?.[1] ?? (sells ? undefined : options.goalId);
  if (goalId) return ["visitors", `goal:${goalId}:conversions` as MetricKey, `goal:${goalId}:rate` as MetricKey];
  if (sells) return ["visitors", "revenue", "revenue_per_visitor"];
  return ["visitors", "bounce_rate"];
}

/** Every column `sourceColumns` may pick, asked for at once, so which ones show follows the result. */
export function sourceQueryMetrics(sort: MetricKey, goalId: string | undefined): readonly MetricKey[] {
  const goals = [GOAL_CONVERSIONS.exec(sort)?.[1], goalId].filter((id): id is string => id !== undefined);
  return [...new Set<MetricKey>([sort, "visitors", "revenue", "revenue_per_visitor", "bounce_rate", ...goals.flatMap((id) => [`goal:${id}:conversions` as MetricKey, `goal:${id}:rate` as MetricKey])])];
}

/** The additive count a metric's shares are taken of: a rate's numerator, an average's total. */
export function shareBasis(key: MetricKey): MetricKey {
  if (key === "revenue_rate") return "paying_visitors";
  if (key === "revenue_per_visitor") return "revenue";
  if (key.endsWith(":rate")) return key.replace(/:rate$/, ":conversions") as MetricKey;
  return key;
}
