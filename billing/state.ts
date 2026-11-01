import type { OrgId } from "../tenancy/index.js";
import type { PlanId } from "./plans.js";

/**
 * - trialing: the app's own 14-day trial, no card, no Polar subscription (D4).
 * - active / past_due: a Polar subscription; past_due keeps collecting while Polar retries payment.
 * - canceled: the subscription was revoked or ended; reports stay readable (D3).
 */
export type BillingStatus = "trialing" | "active" | "past_due" | "canceled";
export type StopReason = "over_quota" | "trial_ended" | "no_plan";

export interface BillingAccount {
  readonly orgId: OrgId;
  readonly status: BillingStatus;
  readonly planId: PlanId;
  readonly trialEndsAt: Date | null;
  readonly periodStart: Date;
  readonly periodEnd: Date;
  readonly cancelAtPeriodEnd: boolean;
  readonly collecting: boolean;
  readonly stopReason: StopReason | null;
  readonly stopNotifiedFor: Date | null;
}

export interface Verdict {
  readonly collecting: boolean;
  readonly stopReason: StopReason | null;
}

/**
 * The whole collection policy, pure (D3, D4): stop when the period's events reach the plan's
 * limit, when the trial is over, or when there is no plan. Usage is events received since
 * `periodStart`, by time of receipt, exact from the period's first instant (usage.ts).
 */
export function decide(account: BillingAccount, usage: number, now: Date): Verdict {
  // TODO:
  // canceled                                   -> { false, "no_plan" }
  // trialing && now >= trialEndsAt             -> { false, "trial_ended" }
  // usage >= PLANS[planId].monthlyEvents       -> { false, "over_quota" }
  // otherwise                                  -> { true, null }
  void account;
  void usage;
  void now;
  throw new Error("not implemented");
}

/** What Polar says about a subscription, parsed from a webhook payload into Tallyo's terms. */
export interface SubscriptionSnapshot {
  readonly orgId: OrgId;
  readonly customerId: string;
  readonly subscriptionId: string;
  readonly planId: PlanId;
  readonly status: Exclude<BillingStatus, "trialing">;
  readonly periodStart: Date;
  readonly periodEnd: Date;
  readonly cancelAtPeriodEnd: boolean;
  /** Polar's modified_at in ms; only a newer snapshot changes the account. */
  readonly version: number;
}
