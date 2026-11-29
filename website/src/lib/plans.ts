import { BILLING_CURRENCIES, type BillingCurrency, currencyOf, PAID_PLAN_IDS, type PlanId, PLANS, priceLabel, priceParts, TRIAL_DAYS } from "../../../billing/plans.ts";
import type { Locale } from "./i18n";

export { BILLING_CURRENCIES, type BillingCurrency, currencyOf, priceLabel, priceParts, TRIAL_DAYS };

export interface PlanCard {
  readonly id: Exclude<PlanId, "trial">;
  readonly name: string;
  readonly monthlyPrice: Readonly<Record<BillingCurrency, number>>;
  readonly monthlyEvents: number;
  readonly maxSites: number | null;
  readonly maxMembers: number | null;
  readonly maxLinks: number | null;
  readonly embedMark: boolean;
  readonly maxGoals: number | null;
  readonly funnels: boolean;
  readonly linkDomain: boolean;
  /** How many months back reports reach; null is the whole retention. */
  readonly historyMonths: number | null;
  readonly retentionMonths: number;
}

/** Free first, then the paid plans from the smallest. */
export const PLAN_CARDS: readonly PlanCard[] = (["free", ...PAID_PLAN_IDS] as const).map((id) => {
  const plan = PLANS[id];
  return {
    id,
    name: plan.label,
    monthlyPrice: plan.monthlyPrice,
    monthlyEvents: plan.monthlyEvents,
    maxSites: plan.maxSites,
    maxMembers: plan.maxMembers,
    maxLinks: plan.maxLinks,
    embedMark: plan.embedMark,
    maxGoals: plan.maxGoals,
    funnels: plan.funnels,
    linkDomain: plan.linkDomain,
    historyMonths: plan.historyDays === null ? null : Math.round(plan.historyDays / 30.4),
    retentionMonths: Math.floor(plan.retentionDays / 30.4),
  };
});

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** 30,000 reads 3 萬, 3 万 or 30K; 2,000,000 reads 200 萬, 200 万 or 2M. */
export function eventsLabel(events: number, locale: Locale): string {
  if (locale === "en") return compact.format(events);
  return events >= 10_000 ? `${(events / 10_000).toLocaleString(locale)} ${locale === "zh-TW" ? "萬" : "万"}` : events.toLocaleString(locale);
}
