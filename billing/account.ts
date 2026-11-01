import type { Database } from "@parlor/data";

import type { OrgId, OrgScope } from "../tenancy/index.js";
import type { PolarApi } from "./polar.js";
import { type PaidPlanId, type PlanId, TRIAL_DAYS } from "./plans.js";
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
  // TODO: insert billing_accounts { scope, status: trialing, planId: trial, trialEndsAt: now + 14 d,
  // periodStart: now, periodEnd: trialEndsAt, collecting: true }.
  void tx;
  void org;
  void now;
  void TRIAL_DAYS;
  throw new Error("not implemented");
}

export async function billingSummary(db: Database, org: OrgScope): Promise<BillingSummary> {
  void db;
  void org;
  throw new Error("not implemented");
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
