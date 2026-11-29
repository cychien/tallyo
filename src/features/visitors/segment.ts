import * as z from "zod/mini";

import { type MetricKey, VISITOR_SEGMENTS } from "../../../analytics/index.js";
import { messages } from "../../i18n/index.js";

const m = messages({
  "zh-TW": { paying: "付費訪客", bounced: "跳出的訪客", online: "正在線上", goal: "完成「{name}」", deletedGoal: "已刪除的目標" },
  "zh-CN": { paying: "付费访客", bounced: "跳出的访客", online: "在线", goal: "完成“{name}”", deletedGoal: "已删除的目标" },
  en: { paying: "Paying visitors", bounced: "Bounced visitors", online: "Online now", goal: "Completed “{name}”", deletedGoal: "Deleted goal" },
});

/** Who the visitor list narrows to, as its URL holds it: a preset (see listVisitors) or a goal's id. */
export type SegmentSearch = (typeof VISITOR_SEGMENTS)[number] | `goal_${string}`;

export const segmentSearchSchema = z.union([z.enum(VISITOR_SEGMENTS), z.templateLiteral(["goal_", z.string().check(z.regex(/^[A-Za-z0-9]{6,32}$/))])]);

export function segmentLabel(segment: SegmentSearch, goalNames: ReadonlyMap<string, string>): string {
  if (segment.startsWith("goal_")) {
    const name = goalNames.get(segment);
    return name ? m("goal", { name }) : m("deletedGoal");
  }
  return m(segment as (typeof VISITOR_SEGMENTS)[number]);
}

/** The people an overview metric is made of; undefined for unique visitors, who are everyone in the list. */
export function metricSegment(metric: MetricKey): SegmentSearch | undefined {
  const goal = /^goal:([^:]+):/.exec(metric);
  if (goal) return goal[1] as `goal_${string}`;
  if (metric === "bounce_rate") return "bounced";
  if (metric === "revenue" || metric === "paying_visitors" || metric === "revenue_rate" || metric === "revenue_per_visitor") return "paying";
  return undefined;
}
