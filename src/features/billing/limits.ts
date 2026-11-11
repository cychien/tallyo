import type { Limit } from "../../../billing/index.js";
import { formatNumber } from "../../lib/format.js";

export function isFull(limit: Limit): boolean {
  return limit.max !== null && limit.used >= limit.max;
}

export function sitesAllowed(max: number | null): string {
  return max === null ? "網站數量不限" : `最多 ${formatNumber(max)} 個網站`;
}

export function membersAllowed(max: number | null): string {
  return max === null ? "成員人數不限" : `最多 ${formatNumber(max)} 位成員`;
}

/** "3 / 5", or just "3" when the plan has no limit. */
export function usedOf(limit: Limit): string {
  return limit.max === null ? formatNumber(limit.used) : `${formatNumber(limit.used)} / ${formatNumber(limit.max)}`;
}

/** Who sets the limit, said in a sentence: "Starter 方案", or "試用期間" for the trial. */
export function limitHolder(plan: { readonly id: string; readonly label: string }): string {
  return plan.id === "trial" ? "試用期間" : `${plan.label} 方案`;
}

/** "最多 20 個網站、10 位成員", the limited ones only; "網站與成員不限" when neither is. */
export function allowance(limits: { readonly sites: Limit; readonly members: Limit }): string {
  const caps = [limits.sites.max !== null ? `${formatNumber(limits.sites.max)} 個網站` : null, limits.members.max !== null ? `${formatNumber(limits.members.max)} 位成員` : null].filter(Boolean);
  return caps.length > 0 ? `最多 ${caps.join("、")}` : "網站與成員不限";
}
