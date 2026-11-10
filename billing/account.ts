import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, eq, lt } from "drizzle-orm";

import { avatarUrl } from "../avatars/index.js";
import { billingAccounts, siteAvatars, sites } from "../schema/index.js";
import { formatScope, type OrgId, type OrgScope, type SiteId } from "../tenancy/index.js";
import type { PolarApi } from "./polar.js";
import { type PaidPlanId, type PlanId, PLANS, TRIAL_DAYS } from "./plans.js";
import { type BillingAccount, type BillingStatus, decide, GRACE_DAYS, graceEndsAt, isLocked, type StopReason, type SubscriptionSnapshot } from "./state.js";

/** What the billing page and the `getBilling` tool show. */
export interface BillingSummary {
  readonly status: BillingStatus;
  readonly plan: { readonly id: PlanId; readonly label: string; readonly monthlyEvents: number };
  readonly trialEndsAt: string | null;
  readonly period: { readonly start: string; readonly end: string };
  readonly usage: {
    readonly events: number;
    readonly asOf: string | null;
    readonly percent: number;
    /** Live sites, and deleted ones that used events this period; most events first. Sums to `events`. */
    readonly bySite: readonly SiteUsage[];
  };
  readonly collecting: boolean;
  readonly stopReason: StopReason | null;
  readonly cancelAtPeriodEnd: boolean;
  readonly canManageInPortal: boolean;
  /** When the org stopped paying (a trial's end, a failed renewal, an ended subscription); null while it pays. */
  readonly unpaidSince: string | null;
  /** When the reports lock, GRACE_DAYS after `unpaidSince`; null while it pays. */
  readonly graceEndsAt: string | null;
  /** Reports, the agent's site tools and API key reads are refused until someone pays. */
  readonly locked: boolean;
}

export interface SiteUsage {
  readonly siteId: SiteId;
  readonly name: string;
  readonly domain: string;
  readonly avatar: string | null;
  readonly events: number;
  readonly deleted: boolean;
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

export async function billingSummary(db: Database, org: OrgScope, now: Date): Promise<BillingSummary> {
  const scope = formatScope(org);
  const [[account], siteRows] = await Promise.all([
    db.select().from(billingAccounts).where(eq(billingAccounts.scope, scope)).limit(1),
    db
      .select({ id: sites.id, name: sites.name, domain: sites.domain, avatarHash: siteAvatars.hash, deletedAt: sites.deletedAt })
      .from(sites)
      .leftJoin(siteAvatars, eq(siteAvatars.siteId, sites.id))
      .where(eq(sites.scope, scope)),
  ]);
  if (!account) throw new ActionError("not_found", "This organization has no billing account.");
  const plan = PLANS[account.planId];
  const terms = accountOf(account);
  const graceEnd = graceEndsAt(terms, now);
  const bySite = siteRows
    .map((site) => ({
      siteId: site.id as SiteId,
      name: site.name,
      domain: site.domain,
      avatar: avatarUrl("site", site.id, site.avatarHash),
      events: account.usageBySite[site.id] ?? 0,
      deleted: site.deletedAt !== null,
    }))
    .filter((site) => !site.deleted || site.events > 0)
    .sort((a, b) => b.events - a.events || a.name.localeCompare(b.name));
  return {
    status: account.status,
    plan: { id: account.planId, label: plan.label, monthlyEvents: plan.monthlyEvents },
    trialEndsAt: account.trialEndsAt?.toISOString() ?? null,
    period: { start: account.periodStart.toISOString(), end: account.periodEnd.toISOString() },
    usage: {
      events: account.usageEvents,
      asOf: account.usageAt?.toISOString() ?? null,
      percent: Math.min(100, Math.round((account.usageEvents / plan.monthlyEvents) * 1000) / 10),
      bySite,
    },
    collecting: account.collecting,
    stopReason: account.stopReason,
    cancelAtPeriodEnd: account.cancelAtPeriodEnd,
    canManageInPortal: account.polarCustomerId !== null,
    unpaidSince: graceEnd ? new Date(graceEnd.getTime() - GRACE_DAYS * 86_400_000).toISOString() : null,
    graceEndsAt: graceEnd?.toISOString() ?? null,
    locked: isLocked(terms, now),
  };
}

/**
 * The gate every site action passes (actions/define.ts): an org past its grace period cannot read
 * reports or change sites until someone pays. Worded for an agent, which gets it as the tool's error.
 */
export async function requireUnlocked(db: Database, org: OrgScope, now: Date): Promise<void> {
  const [row] = await db
    .select({
      status: billingAccounts.status,
      trialEndsAt: billingAccounts.trialEndsAt,
      unpaidSince: billingAccounts.unpaidSince,
      periodEnd: billingAccounts.periodEnd,
    })
    .from(billingAccounts)
    .where(eq(billingAccounts.scope, formatScope(org)))
    .limit(1);
  if (!row || !isLocked(row, now)) return;
  const reason = row.status === "trialing" ? "its trial ended" : row.status === "past_due" ? "its last payment failed" : "its subscription ended";
  throw new ActionError(
    "forbidden",
    `This organization's reports are locked: ${reason} and the ${GRACE_DAYS}-day grace period is over. ` +
      "An owner can choose a plan (startCheckout) or update the payment method (openBillingPortal); see getBilling.",
  );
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
 * Revokes every subscription Polar holds for the org, so an org about to be deleted is never charged
 * again: one paid for moments ago counts even though its webhook has not arrived. Throws when Polar
 * cannot answer or refuses, so the caller keeps the org.
 */
export async function endSubscriptions(polar: PolarApi, org: OrgId): Promise<void> {
  for (const subscriptionId of await polar.activeSubscriptions(org)) await polar.revokeSubscription(subscriptionId);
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
  // Polar's past_due covers its whole retry schedule; the grace period counts from the first failure.
  const stillUnpaid = (account.status === "past_due" || account.status === "canceled") && account.unpaidSince !== null;
  const unpaidSince = snapshot.status === "active" ? null : stillUnpaid ? account.unpaidSince : new Date(snapshot.version);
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
    unpaidSince,
    usageEvents: usage,
    ...(newPeriod ? { usageBySite: {}, usageHeadEvents: null, usageHeadHourEvents: null, usageHeadBySite: null } : {}),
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
    unpaidSince: row.unpaidSince,
  };
}
