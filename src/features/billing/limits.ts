import type { Limit } from "../../../billing/index.js";
import { chinese, intlLocale, messages } from "../../i18n/index.js";
import { formatNumber } from "../../lib/format.js";

const m = messages({
  "zh-TW": {
    sitesUnlimited: "網站數量不限",
    sitesMax: "最多 {n} 個網站",
    membersUnlimited: "成員人數不限",
    membersMax: "最多 {n} 位成員",
    trialHolder: "試用期間",
    planHolder: "{plan} 方案",
    trial: "試用",
    sites: "{n} 個網站",
    members: "{n} 位成員",
    upTo: "最多 {caps}",
    unlimited: "網站與成員不限",
  },
  "zh-CN": {
    sitesUnlimited: "网站数量不限",
    sitesMax: "最多 {n} 个网站",
    membersUnlimited: "成员人数不限",
    membersMax: "最多 {n} 位成员",
    trialHolder: "试用期间",
    planHolder: "{plan} 方案",
    trial: "试用",
    sites: "{n} 个网站",
    members: "{n} 位成员",
    upTo: "最多 {caps}",
    unlimited: "网站与成员不限",
  },
  en: {
    sitesUnlimited: "Unlimited sites",
    sitesMax: { one: "Up to {n} site", other: "Up to {n} sites" },
    membersUnlimited: "Unlimited members",
    membersMax: { one: "Up to {n} member", other: "Up to {n} members" },
    trialHolder: "The trial",
    planHolder: "The {plan} plan",
    trial: "Trial",
    sites: { one: "{n} site", other: "{n} sites" },
    members: { one: "{n} member", other: "{n} members" },
    upTo: "Up to {caps}",
    unlimited: "Unlimited sites and members",
  },
});

const conjunction = new Intl.ListFormat(intlLocale, { type: "conjunction" });
const disjunction = new Intl.ListFormat(intlLocale, { type: "disjunction" });

/** "A、B" or "A and B". */
export function listAnd(items: readonly string[]): string {
  return chinese ? items.join("、") : conjunction.format(items);
}

/** "A或B" or "A or B". */
export function listOr(items: readonly string[]): string {
  return chinese ? items.join("或") : disjunction.format(items);
}

export function isFull(limit: Limit): boolean {
  return limit.max !== null && limit.used >= limit.max;
}

export function sitesCount(n: number): string {
  return m("sites", { n: formatNumber(n), count: n });
}

export function membersCount(n: number): string {
  return m("members", { n: formatNumber(n), count: n });
}

export function sitesAllowed(max: number | null): string {
  return max === null ? m("sitesUnlimited") : m("sitesMax", { n: formatNumber(max), count: max });
}

export function membersAllowed(max: number | null): string {
  return max === null ? m("membersUnlimited") : m("membersMax", { n: formatNumber(max), count: max });
}

/** "3 / 5", or just "3" when the plan has no limit. */
export function usedOf(limit: Limit): string {
  return limit.max === null ? formatNumber(limit.used) : `${formatNumber(limit.used)} / ${formatNumber(limit.max)}`;
}

/** The plan's name: the paid plans' own, the trial's in the app's language. */
export function planName(plan: { readonly id: string; readonly label: string }): string {
  return plan.id === "trial" ? m("trial") : plan.label;
}

/** Who sets the limit, said in a sentence: "Starter 方案", or "試用期間" for the trial. */
export function limitHolder(plan: { readonly id: string; readonly label: string }): string {
  return plan.id === "trial" ? m("trialHolder") : m("planHolder", { plan: plan.label });
}

/** "最多 20 個網站、10 位成員" (the limited ones only), or "網站與成員不限" when neither is. */
export function caps(maxSites: number | null, maxMembers: number | null): string {
  const limited = [maxSites !== null ? sitesCount(maxSites) : null, maxMembers !== null ? membersCount(maxMembers) : null].filter((cap): cap is string => cap !== null);
  return limited.length > 0 ? m("upTo", { caps: listAnd(limited) }) : m("unlimited");
}

export function allowance(limits: { readonly sites: Limit; readonly members: Limit }): string {
  return caps(limits.sites.max, limits.members.max);
}
