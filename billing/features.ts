import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, count, eq, isNull } from "drizzle-orm";

import { billingAccounts, goals } from "../schema/index.js";
import { type PlanId, PLANS } from "./plans.js";

/**
 * What a plan includes besides its seats (seats.ts): funnels, custom short-link domains, and how many goals a site may have.
 * How far back reports reach is the third, applied where a range is resolved (tenancy `SiteHistory`).
 * An org that moved to a smaller plan keeps what it made and cannot add to it or run it. Worded for
 * an agent, which gets the refusal as the tool's error.
 */
const UPGRADE = "An owner can move to a larger plan (listPlans, then startCheckout or openBillingPortal).";

async function planOf(db: Database, scope: string): Promise<PlanId> {
  const [account] = await db.select({ planId: billingAccounts.planId }).from(billingAccounts).where(eq(billingAccounts.scope, scope)).limit(1);
  if (!account) throw new ActionError("not_found", "This organization has no billing account.");
  return account.planId;
}

/** Refuses saving or running a funnel on a plan without funnels. */
export async function requireFunnels(db: Database, scope: string): Promise<void> {
  const plan = PLANS[await planOf(db, scope)];
  if (!plan.funnels) throw new ActionError("forbidden", `The ${plan.label} plan has no funnels. ${UPGRADE}`);
}

/** Refuses a site's own short-link domain on a plan without it. */
export async function requireLinkDomain(db: Database, scope: string): Promise<void> {
  const plan = PLANS[await planOf(db, scope)];
  if (!plan.linkDomain) throw new ActionError("forbidden", `The ${plan.label} plan has no custom short-link domains; Growth and larger plans have them. ${UPGRADE}`);
}

/** Refuses a new goal on a site that has as many as the plan allows. */
export async function requireGoalRoom(db: Database, scope: string, siteId: string): Promise<void> {
  const plan = PLANS[await planOf(db, scope)];
  if (plan.maxGoals === null) return;
  const [row] = await db.select({ n: count() }).from(goals).where(and(eq(goals.scope, scope), eq(goals.siteId, siteId), isNull(goals.deletedAt), isNull(goals.archivedAt)));
  if ((row?.n ?? 0) < plan.maxGoals) return;
  throw new ActionError("forbidden", `The ${plan.label} plan allows ${plan.maxGoals} goals per site, and this site is at the limit. ${UPGRADE} Or delete a goal.`);
}
