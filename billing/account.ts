import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, count, eq, inArray, isNotNull, lt } from "drizzle-orm";

import { avatarUrl } from "../avatars/index.js";
import { billingAccounts, links, siteAvatars, sites } from "../schema/index.js";
import { formatScope, type OrgId, type OrgScope, type Role, type SiteId } from "../tenancy/index.js";
import type { PolarApi } from "./polar.js";
import { type BillingCurrency, type PaidPlanId, type PlanId, PLANS, TRIAL_DAYS } from "./plans.js";
import { FIT_DAYS, overPlan, seatColumns, seatsFrom, seatsOf } from "./seats.js";
import { type BillingAccount, type BillingStatus, decide, DELETE_AFTER_DAYS, deletesAt, freeTerms, GRACE_DAYS, graceEndsAt, isLocked, type StopReason, type SubscriptionSnapshot } from "./state.js";

/** What the billing page and the `getBilling` tool show. */
export interface BillingSummary {
  readonly status: BillingStatus;
  /** `maxGoals` is per site and `historyDays` how far back reports reach; null on either is no limit. */
  readonly plan: {
    readonly id: PlanId;
    readonly label: string;
    readonly monthlyEvents: number;
    readonly retentionDays: number;
    readonly embedMark: boolean;
    readonly maxGoals: number | null;
    readonly funnels: boolean;
    /** Sites may serve short links on their own domain. */
    readonly linkDomain: boolean;
    readonly historyDays: number | null;
  };
  /** Live sites, members plus pending invitations, and short links, against the plan's limits (null max is no limit). */
  readonly limits: { readonly sites: Limit; readonly members: Limit; readonly links: Limit };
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
  /** When the subscription's renewal failed; null on the trial, on Free and while it pays. */
  readonly unpaidSince: string | null;
  /** When the reports lock, GRACE_DAYS after `unpaidSince`; null while it pays. */
  readonly graceEndsAt: string | null;
  /** Reports, the agent's site tools and API key reads are refused until someone pays. */
  readonly locked: boolean;
  /** When the org, its sites and all their data are deleted unless the failed renewal is paid; null otherwise. */
  readonly deletesAt: string | null;
  /** Once a renewal fails: days the reports stay readable, and days until the org and its data are deleted. */
  readonly unpaidPolicy: { readonly graceDays: number; readonly deleteAfterDays: number };
  /**
   * More sites or members than the plan allows, as after moving to a smaller plan: until an owner
   * chooses what to keep (getPlanFit, applyPlanFit), owners cannot use the site tools. By `decideBy`
   * the choice is made for them.
   */
  readonly fit: { readonly over: boolean; readonly decideBy: string | null };
}

export interface Limit {
  readonly used: number;
  readonly max: number | null;
}

export interface SiteUsage {
  readonly siteId: SiteId;
  readonly name: string;
  readonly domain: string;
  readonly avatar: string | null;
  readonly events: number;
  readonly deleted: boolean;
  readonly archived: boolean;
}

/** Called in `createOrg`'s transaction: every org starts on the 14-day trial (D4), quoted in `currency` from then on, and moves to Free when it ends. */
export async function openTrial(tx: Database, org: OrgScope, now: Date, currency: BillingCurrency): Promise<void> {
  const trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * 86_400_000);
  await tx.insert(billingAccounts).values({
    scope: formatScope(org),
    status: "trialing",
    planId: "trial",
    currency,
    trialEndsAt,
    periodStart: now,
    periodEnd: trialEndsAt,
    collecting: true,
  });
}

/** The public demo's account: the largest plan, paid through a period that never ends, so nothing locks or stops it. */
export async function openDemoAccount(tx: Database, org: OrgScope, now: Date): Promise<void> {
  await tx
    .insert(billingAccounts)
    .values({ scope: formatScope(org), status: "active", planId: "scale", currency: "TWD", periodStart: now, periodEnd: DEMO_PERIOD_END, collecting: true })
    .onConflictDoNothing();
}

const DEMO_PERIOD_END = new Date("2100-01-01T00:00:00Z");

export async function billingSummary(db: Database, org: OrgScope, now: Date): Promise<BillingSummary> {
  const scope = formatScope(org);
  const [[account], siteRows, seats, shortLinks] = await Promise.all([
    db.select().from(billingAccounts).where(eq(billingAccounts.scope, scope)).limit(1),
    db
      .select({ id: sites.id, name: sites.name, domain: sites.domain, avatarHash: siteAvatars.hash, deletedAt: sites.deletedAt, archivedAt: sites.archivedAt })
      .from(sites)
      .leftJoin(siteAvatars, eq(siteAvatars.siteId, sites.id))
      .where(eq(sites.scope, scope)),
    seatsOf(db, scope, now),
    shortLinksOf(db, scope),
  ]);
  if (!account) throw new ActionError("not_found", "This organization has no billing account.");
  const plan = PLANS[account.planId];
  const terms = accountOf(account);
  const graceEnd = graceEndsAt(terms);
  const bySite = siteRows
    .map((site) => ({
      siteId: site.id as SiteId,
      name: site.name,
      domain: site.domain,
      avatar: avatarUrl("site", site.id, site.avatarHash),
      events: account.usageBySite[site.id] ?? 0,
      deleted: site.deletedAt !== null,
      archived: site.archivedAt !== null,
    }))
    .filter((site) => (!site.deleted && !site.archived) || site.events > 0)
    .sort((a, b) => b.events - a.events || a.name.localeCompare(b.name));
  return {
    status: account.status,
    plan: {
      id: account.planId,
      label: plan.label,
      monthlyEvents: plan.monthlyEvents,
      retentionDays: plan.retentionDays,
      embedMark: plan.embedMark,
      maxGoals: plan.maxGoals,
      funnels: plan.funnels,
      linkDomain: plan.linkDomain,
      historyDays: plan.historyDays,
    },
    limits: {
      sites: { used: seats.sites, max: plan.maxSites },
      members: { used: seats.members, max: plan.maxMembers },
      links: { used: shortLinks, max: plan.maxLinks },
    },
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
    unpaidPolicy: { graceDays: GRACE_DAYS, deleteAfterDays: DELETE_AFTER_DAYS },
    deletesAt: deletesAt({ ...terms, lockNoticeFor: account.lockNoticeFor, lockNotice: account.lockNotice, lockNoticeAt: account.lockNoticeAt }, now)?.toISOString() ?? null,
    fit: {
      over: overPlan(account.planId, seats),
      decideBy: account.overLimitSince ? new Date(account.overLimitSince.getTime() + FIT_DAYS * 86_400_000).toISOString() : null,
    },
  };
}

/** The org's short links, archived ones included: they keep redirecting, so they keep counting. */
export async function shortLinksOf(db: Database, scope: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(links).where(and(eq(links.scope, scope), isNotNull(links.code)));
  return row?.n ?? 0;
}

/**
 * The orgs among `scopes` whose reports are locked (unpaid past the grace period): what
 * `requireSiteAccess` refuses, for work that runs outside an action, such as notifications.
 */
export async function lockedOrgs(db: Database, scopes: readonly string[], now: Date): Promise<ReadonlySet<string>> {
  if (scopes.length === 0) return new Set();
  const rows = await db
    .select({
      scope: billingAccounts.scope,
      status: billingAccounts.status,
      unpaidSince: billingAccounts.unpaidSince,
      periodEnd: billingAccounts.periodEnd,
    })
    .from(billingAccounts)
    .where(inArray(billingAccounts.scope, [...new Set(scopes)]));
  return new Set(rows.filter((row) => isLocked(row, now)).map((row) => row.scope));
}

/**
 * The gate every site action passes (actions/define.ts): an org whose renewal failed cannot read
 * reports or change sites past the grace period until someone pays, and while it has more sites or members than its plan
 * allows, its owners cannot until they choose what to keep. Worded for an agent, which gets it as
 * the tool's error.
 */
export async function requireSiteAccess(db: Database, org: OrgScope, role: Role, now: Date): Promise<void> {
  const scope = formatScope(org);
  const [row] = await db
    .select({
      status: billingAccounts.status,
      planId: billingAccounts.planId,
      unpaidSince: billingAccounts.unpaidSince,
      periodEnd: billingAccounts.periodEnd,
      ...seatColumns(scope, now),
    })
    .from(billingAccounts)
    .where(eq(billingAccounts.scope, scope))
    .limit(1);
  if (!row) return;
  if (isLocked(row, now)) {
    throw new ActionError(
      "forbidden",
      `This organization's reports are locked: its last payment failed and the ${GRACE_DAYS}-day grace period is over. ` +
        "An owner can update the payment method (openBillingPortal); see getBilling.",
    );
  }
  if (role === "owner" && overPlan(row.planId, seatsFrom(row))) {
    throw new ActionError(
      "forbidden",
      `This organization has more sites or members, or a site with more goals, than its ${PLANS[row.planId].label} plan allows. ` +
        "Choose which to keep first (getPlanFit, then applyPlanFit); until then an owner's site tools are refused.",
    );
  }
}

/** The currency the org's plan prices are shown and charged in. */
export async function accountCurrency(db: Database, org: OrgScope): Promise<BillingCurrency> {
  const [account] = await db.select({ currency: billingAccounts.currency }).from(billingAccounts).where(eq(billingAccounts.scope, formatScope(org))).limit(1);
  if (!account) throw new ActionError("not_found", "This organization has no billing account.");
  return account.currency;
}

/** A Polar checkout for `planId` in the org's currency, with the org as the customer's external id (A13 upgrade). */
export async function checkoutUrl(
  db: Database,
  polar: PolarApi,
  org: OrgScope,
  planId: PaidPlanId,
  customerEmail: string,
  origin: string,
  visitorRef?: string,
): Promise<string> {
  const productId = process.env[PLANS[planId].polarProductEnv];
  if (!productId) throw new ActionError("internal", `Plan ${planId} has no Polar product configured.`);
  const currency = await accountCurrency(db, org);
  const { url } = await polar.createCheckout({ productId, orgId: org.orgId, currency, customerEmail, successUrl: `${origin}/billing?checkout=done`, visitorRef });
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
 * not newer than `subscriptionVersion` changes nothing. A subscription that ended moves the org to
 * Free, in a month that starts then. A new period resets the usage baseline, so an org stopped for
 * overage starts collecting again at renewal. Returns whether the account changed, so the caller
 * republishes the org's edge config.
 */
export async function applySubscription(
  tx: Database,
  snapshot: SubscriptionSnapshot,
): Promise<{ readonly changed: boolean }> {
  const scope = formatScope({ kind: "org", orgId: snapshot.orgId });
  const [account] = await tx.select().from(billingAccounts).where(eq(billingAccounts.scope, scope)).limit(1);
  if (!account || snapshot.version <= account.subscriptionVersion) return { changed: false };
  if (snapshot.status === "canceled" && account.status === "free") {
    await tx.update(billingAccounts).set({ subscriptionVersion: snapshot.version }).where(and(eq(billingAccounts.scope, scope), lt(billingAccounts.subscriptionVersion, snapshot.version)));
    return { changed: false };
  }
  // Polar's past_due covers its whole retry schedule; the grace period counts from the first failure.
  const stillUnpaid = account.status === "past_due" && account.unpaidSince !== null;
  const terms =
    snapshot.status === "canceled"
      ? freeTerms(new Date(snapshot.version))
      : {
          status: snapshot.status,
          planId: snapshot.planId,
          trialEndsAt: null,
          periodStart: snapshot.periodStart,
          periodEnd: snapshot.periodEnd,
          cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd,
          unpaidSince: snapshot.status === "active" ? null : stillUnpaid ? account.unpaidSince : new Date(snapshot.version),
        };
  const newPeriod = account.periodStart.getTime() !== terms.periodStart.getTime();
  const usage = newPeriod ? 0 : account.usageEvents;
  if (snapshot.currency === null) console.error(JSON.stringify({ event: "polar_subscription_currency_unpriced", org: snapshot.orgId, subscription: snapshot.subscriptionId }));
  const next = {
    ...terms,
    currency: snapshot.currency ?? account.currency,
    polarCustomerId: snapshot.customerId || account.polarCustomerId,
    polarSubscriptionId: snapshot.subscriptionId,
    subscriptionVersion: snapshot.version,
    usageEvents: usage,
    ...(newPeriod ? NEW_PERIOD_USAGE : {}),
  };
  const verdict = decide(next, usage);
  await tx
    .update(billingAccounts)
    .set({ ...next, collecting: verdict.collecting, stopReason: verdict.stopReason, updatedAt: new Date() })
    .where(and(eq(billingAccounts.scope, scope), lt(billingAccounts.subscriptionVersion, snapshot.version)));
  return { changed: true };
}

/** What a period's first instant resets: the usage counted so far and its head. */
const NEW_PERIOD_USAGE = { usageEvents: 0, usageBySite: {}, usageHeadEvents: null, usageHeadHourEvents: null, usageHeadBySite: null } as const;

/**
 * Moves an org to the free month that starts at `start` (state.ts `freeMonthDue`): from a trial
 * that ran out, or into the next free month. It collects again from zero. Returns the row as stored.
 */
export async function startFreeMonth(db: Database, scope: string, start: Date, now: Date): Promise<typeof billingAccounts.$inferSelect | undefined> {
  const [row] = await db
    .update(billingAccounts)
    .set({ ...freeTerms(start), ...NEW_PERIOD_USAGE, collecting: true, stopReason: null, updatedAt: now })
    .where(eq(billingAccounts.scope, scope))
    .returning();
  return row;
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
