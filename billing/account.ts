import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { eq } from "drizzle-orm";

import { billingAccounts } from "../schema/billing.js";
import { formatScope, type OrgId, type OrgScope } from "../tenancy/index.js";
import type { PolarApi } from "./polar.js";
import { type PaidPlanId, type PlanId, PLANS, TRIAL_DAYS } from "./plans.js";
import type { BillingStatus, StopReason, SubscriptionSnapshot } from "./state.js";

/** What the billing page and the `getBilling` tool show. */
export interface BillingSummary {
  readonly status: BillingStatus;
  readonly plan: { readonly id: PlanId; readonly label: string; readonly monthlyEvents: number };
  readonly trialEndsAt: string | null;
  readonly period: { readonly start: string; readonly end: string };
  readonly usage: { readonly events: number; readonly asOf: string | null; readonly percent: number };
  readonly collecting: boolean;
  readonly stopReason: StopReason | null;
  readonly cancelAtPeriodEnd: boolean;
  readonly canManageInPortal: boolean;
}

/** Called in `createOrg`'s transaction: every org starts on the 14-day trial (D4). */
export async function openTrial(tx: Database, org: OrgScope, now: Date): Promise<void> {
  const trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * 86_400_000);
  await tx.insert(billingAccounts).values({
    scope: formatScope(org),
    status: "trialing",
    planId: "trial",
    trialEndsAt,
    periodStart: now,
    periodEnd: trialEndsAt,
    collecting: true,
  });
}

export async function billingSummary(db: Database, org: OrgScope): Promise<BillingSummary> {
  const [account] = await db.select().from(billingAccounts).where(eq(billingAccounts.scope, formatScope(org))).limit(1);
  if (!account) throw new ActionError("not_found", "This organization has no billing account.");
  const plan = PLANS[account.planId];
  return {
    status: account.status,
    plan: { id: account.planId, label: plan.label, monthlyEvents: plan.monthlyEvents },
    trialEndsAt: account.trialEndsAt?.toISOString() ?? null,
    period: { start: account.periodStart.toISOString(), end: account.periodEnd.toISOString() },
    usage: {
      events: account.usageEvents,
      asOf: account.usageAt?.toISOString() ?? null,
      percent: Math.min(100, Math.round((account.usageEvents / plan.monthlyEvents) * 1000) / 10),
    },
    collecting: account.collecting,
    stopReason: account.stopReason,
    cancelAtPeriodEnd: account.cancelAtPeriodEnd,
    canManageInPortal: account.polarCustomerId !== null,
  };
}

/** A Polar checkout for `planId`, with the org as the customer's external id (A13 upgrade). */
export async function checkoutUrl(
  polar: PolarApi,
  org: OrgId,
  planId: PaidPlanId,
  customerEmail: string,
  origin: string,
): Promise<string> {
  // TODO: productId = process.env[PLANS[planId].polarProductEnv]; successUrl = `${origin}/billing?checkout=done`
  void polar;
  void org;
  void planId;
  void customerEmail;
  void origin;
  throw new Error("not implemented");
}

export async function portalUrl(polar: PolarApi, org: OrgId): Promise<string> {
  void polar;
  void org;
  throw new Error("not implemented");
}

/**
 * Applies a subscription snapshot from a webhook, idempotently and in version order: a snapshot
 * not newer than `subscriptionVersion` changes nothing. A new period resets the usage baseline, so
 * an org stopped for overage starts collecting again at renewal. Returns whether the account
 * changed, so the caller republishes the org's edge config.
 */
export async function applySubscription(
  tx: Database,
  snapshot: SubscriptionSnapshot,
): Promise<{ readonly changed: boolean }> {
  // TODO: update billing_accounts set ... where scope = org scope and subscription_version < version;
  // a new period_start also sets usage_events = 0 and usage_head_events = null; collecting is
  // recomputed by decide() with the stored usage for the new period (0 if new period).
  void tx;
  void snapshot;
  throw new Error("not implemented");
}
