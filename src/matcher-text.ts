import type { Matcher } from "../analytics/index.js";
import { messages, t } from "./i18n/index.js";

const m = messages({
  "zh-TW": { event: "事件 {event}", view: "瀏覽 {path}", or: " 或 ", and: "，" },
  "zh-CN": { event: "事件 {event}", view: "浏览 {path}", or: " 或 ", and: "，" },
  en: { event: "Event {event}", view: "Views {path}", or: " or ", and: ", " },
});

/** A goal or funnel step in words: 「事件 signup」, 「瀏覽 /pricing*，plan 是 pro」. */
export function describeMatcherText(matcher: Matcher): string {
  const head = matcher.kind === "event" ? m("event", { event: matcher.event }) : m("view", { path: matcher.path });
  const where = describeConditionsText(matcher);
  return where ? `${head}${m("and")}${where}` : head;
}

/** A matcher's property conditions alone: 「plan 是 pro，coupon 包含 VIP」, empty when it has none. */
export function describeConditionsText(matcher: Matcher): string {
  return matcher.where.map((condition) => `${condition.property} ${t(`op.${condition.op}`)} ${condition.values.join(m("or"))}`).join(m("and"));
}
