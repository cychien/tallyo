import { type PaidPlanId, PAID_PLAN_IDS, PLANS, TRIAL_DAYS } from "../../../billing/plans.ts";

export { TRIAL_DAYS };

export interface PlanCard {
  readonly id: PaidPlanId;
  readonly name: string;
  readonly monthlyPrice: number;
  readonly monthlyEvents: number;
  readonly maxSites: number | null;
  readonly maxMembers: number | null;
  readonly retentionMonths: number;
}

/** The label is the one Polar bills, so the price is read from it rather than kept twice. */
function priceOf(label: string): number {
  const match = /^每月 NT\$([\d,]+)$/.exec(label);
  if (!match?.[1]) throw new Error(`A paid plan's price label must read "每月 NT$<amount>", got "${label}"`);
  return Number(match[1].replaceAll(",", ""));
}

export const PLAN_CARDS: readonly PlanCard[] = PAID_PLAN_IDS.map((id) => {
  const plan = PLANS[id];
  return {
    id,
    name: plan.label,
    monthlyPrice: priceOf(plan.priceLabel),
    monthlyEvents: plan.monthlyEvents,
    maxSites: plan.maxSites,
    maxMembers: plan.maxMembers,
    retentionMonths: Math.floor(plan.retentionDays / 30.4),
  };
});

/** 30,000 reads 3 萬; 2,000,000 reads 200 萬. */
export function eventsLabel(events: number): string {
  return events >= 10_000 ? `${(events / 10_000).toLocaleString("zh-TW")} 萬` : events.toLocaleString("zh-TW");
}
