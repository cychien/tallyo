import { BILLING_CURRENCIES, type BillingCurrency, currencyOf, PAID_PLAN_IDS, type PaidPlanId, PLANS, priceLabel, priceParts, TRIAL_DAYS } from "../../../billing/plans.ts";
import type { Locale } from "./i18n";

export { BILLING_CURRENCIES, type BillingCurrency, currencyOf, priceLabel, priceParts, TRIAL_DAYS };

export interface PlanCard {
  readonly id: PaidPlanId;
  readonly name: string;
  readonly monthlyPrice: Readonly<Record<BillingCurrency, number>>;
  readonly monthlyEvents: number;
  readonly maxSites: number | null;
  readonly maxMembers: number | null;
  readonly retentionMonths: number;
}

export const PLAN_CARDS: readonly PlanCard[] = PAID_PLAN_IDS.map((id) => {
  const plan = PLANS[id];
  return {
    id,
    name: plan.label,
    monthlyPrice: plan.monthlyPrice,
    monthlyEvents: plan.monthlyEvents,
    maxSites: plan.maxSites,
    maxMembers: plan.maxMembers,
    retentionMonths: Math.floor(plan.retentionDays / 30.4),
  };
});

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** 30,000 reads 3 萬 or 30K; 2,000,000 reads 200 萬 or 2M. */
export function eventsLabel(events: number, locale: Locale): string {
  if (locale !== "zh-TW") return compact.format(events);
  return events >= 10_000 ? `${(events / 10_000).toLocaleString("zh-TW")} 萬` : events.toLocaleString("zh-TW");
}
