import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, eq, lt } from "drizzle-orm";

import { billingAccounts } from "../schema/billing.js";
import { formatScope, type OrgId, type OrgScope } from "../tenancy/index.js";
import type { PolarApi } from "./polar.js";
import { type PaidPlanId, type PlanId, PLANS, TRIAL_DAYS } from "./plans.js";
import { type BillingAccount, type BillingStatus, decide, type StopReason, type SubscriptionSnapshot } from "./state.js";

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
  const productId = process.env[PLANS[planId].polarProductEnv];
  if (!productId) throw new ActionError("internal", `Plan ${planId} has no Polar product configured.`);
  const { url } = await polar.createCheckout({ productId, orgId: org, customerEmail, successUrl: `${origin}/billing?checkout=done` });
  return url;
}

export async function portalUrl(polar: PolarApi, org: OrgId): Promise<string> {
  return (await polar.createPortalSession(org)).url;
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
  const scope = formatScope({ kind: "org", orgId: snapshot.orgId });
  const [account] = await tx.select().from(billingAccounts).where(eq(billingAccounts.scope, scope)).limit(1);
  if (!account || snapshot.version <= account.subscriptionVersion) return { changed: false };
  const newPeriod = account.periodStart.getTime() !== snapshot.periodStart.getTime();
  const usage = newPeriod ? 0 : account.usageEvents;
  const next = {
    status: snapshot.status,
    planId: snapshot.planId,
    trialEndsAt: null,
    polarCustomerId: snapshot.customerId || account.polarCustomerId,
    polarSubscriptionId: snapshot.subscriptionId,
    periodStart: snapshot.periodStart,
    periodEnd: snapshot.periodEnd,
    cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd,
    subscriptionVersion: snapshot.version,
    usageEvents: usage,
    ...(newPeriod ? { usageHeadEvents: null, usageHeadHourEvents: null } : {}),
  };
  const verdict = decide(
    { ...accountOf(account), ...next, orgId: snapshot.orgId, trialEndsAt: null },
    usage,
    new Date(),
  );
  await tx
    .update(billingAccounts)
    .set({ ...next, collecting: verdict.collecting, stopReason: verdict.stopReason, updatedAt: new Date() })
    .where(and(eq(billingAccounts.scope, scope), lt(billingAccounts.subscriptionVersion, snapshot.version)));
  return { changed: true };
}

/** A billing_accounts row in the terms `decide` reads. */
export function accountOf(row: typeof billingAccounts.$inferSelect): BillingAccount {
  return {
    orgId: row.scope.replace(/^org:/, "") as OrgId,
    status: row.status,
    planId: row.planId,
    trialEndsAt: row.trialEndsAt,
    periodStart: row.periodStart,
    periodEnd: row.periodEnd,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    collecting: row.collecting,
    stopReason: row.stopReason,
    stopNotifiedFor: row.stopNotifiedFor,
  };
}
