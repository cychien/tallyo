import type { Matcher } from "../analytics/index.js";
import { t } from "./i18n/index.js";

/** A goal or funnel step in words: 「事件 signup」, 「瀏覽 /pricing*，plan 是 pro」. */
export function describeMatcherText(matcher: Matcher): string {
  const head = matcher.kind === "event" ? `事件 ${matcher.event}` : `瀏覽 ${matcher.path}`;
  const where = describeConditionsText(matcher);
  return where ? `${head}，${where}` : head;
}

/** A matcher's property conditions alone: 「plan 是 pro，coupon 包含 VIP」, empty when it has none. */
export function describeConditionsText(matcher: Matcher): string {
  return matcher.where.map((condition) => `${condition.property} ${t(`op.${condition.op}`)} ${condition.values.join(" 或 ")}`).join("，");
}
