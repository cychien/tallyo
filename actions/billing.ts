import { ActionError } from "@parlor/core";
import { eq } from "drizzle-orm";
import { z } from "zod";

import {
  accountCurrency,
  applyFit,
  type BillingCurrency,
  type BillingSummary,
  billingSummary,
  checkoutUrl,
  type PlanFit,
  planFit,
  PAID_PLAN_IDS,
  type PlanId,
  PLANS,
  portalUrl,
} from "../billing/index.js";
import { formatVisitorRef } from "../ingest/visitor-ref.js";
import { platform } from "../platform/index.js";
import { formatScope } from "../tenancy/index.js";
import { publishOrg } from "../edge/index.js";
import { billingAccounts, invitations, memberships, siteAvatars, sites, user } from "../schema/index.js";
import { orgAction } from "./define.js";

export interface PlanSummary {
  readonly id: PlanId;
  readonly label: string;
  readonly monthlyEvents: number;
  /** Null is no limit. */
  readonly maxSites: number | null;
  /** Members plus pending invitations; null is no limit. */
  readonly maxMembers: number | null;
  readonly retentionDays: number;
  /** A month, in `currency`. */
  readonly monthlyPrice: number;
  /** The organization's billing currency: what a checkout charges and a subscription renews in. */
  readonly currency: BillingCurrency;
}

export const billingActions = {
  getBilling: orgAction({
    description:
      "The organization's plan, trial, current period, events used against the limit and by site, and whether " +
      "collection is stopped and why, and sites and members against the plan's limits. Usage is recounted every minute. " +
      "Over the plan's event limit, reports stay readable. An org that stops paying (its trial ended, a renewal failed, " +
      "its subscription ended) keeps its reports until graceEndsAt; after that `locked` is true and every site tool is " +
      "refused until an owner pays. At deletesAt the org, its sites and all their data are deleted. " +
      "`fit.over` means more sites or members than the plan allows (after moving to a smaller plan): owners must choose what to keep " +
      "(getPlanFit, applyPlanFit) before they can use the site tools; by `fit.decideBy` it is chosen for them.",
    role: "viewer",
    input: z.object({}),
    reads: [billingAccounts, sites, siteAvatars, memberships, invitations],
    run: (_input, { db, org }): Promise<BillingSummary> => billingSummary(db, org, platform().now()),
  }),

  listPlans: orgAction({
    description:
      "The plans you can subscribe to, with their monthly event, site and member limits and their monthly price in the organization's billing currency (TWD or USD).",
    role: "viewer",
    input: z.object({}),
    reads: [billingAccounts],
    run: async (_input, { db, org }): Promise<readonly PlanSummary[]> => {
      const currency = await accountCurrency(db, org);
      return PAID_PLAN_IDS.map((id) => {
        const { label, monthlyEvents, maxSites, maxMembers, retentionDays, monthlyPrice } = PLANS[id];
        return { id, label, monthlyEvents, maxSites, maxMembers, retentionDays, monthlyPrice: monthlyPrice[currency], currency };
      });
    },
  }),

  getPlanFit: orgAction({
    description:
      "The live sites (with events in the last 30 days), members (with when they last used Tallyo) and pending invitations, " +
      "against the plan's limits, most worth keeping first, with a suggested choice that fits. For applyPlanFit.",
    role: "owner",
    input: z.object({}),
    reads: [billingAccounts, sites, siteAvatars, memberships, invitations],
    run: (_input, { db, org, access }): Promise<PlanFit> =>
      planFit(db, platform().control, formatScope(org), platform().now(), access.caller.kind === "member" ? access.caller.userId : null),
  }),

  applyPlanFit: orgAction({
    description:
      "When the organization has more sites or members than its plan allows: keep exactly these sites, members and pending invitations. " +
      "Every other live site is archived (stops collecting, data kept, restoreSite brings it back), every other member removed " +
      "(they get an email) and every other invitation revoked. The kept ones must fit the plan and include you.",
    role: "owner",
    input: z.object({
      siteIds: z.array(z.string()).max(1000),
      userIds: z.array(z.string()).max(1000),
      invitationIds: z.array(z.string()).max(1000),
    }),
    writes: [sites, memberships, invitations, billingAccounts],
    confirm: true,
    run: async (keep, { db, org, access }) => {
      if (access.caller.kind !== "member") throw new ActionError("forbidden", "Choosing what to keep needs a signed-in owner.");
      const outside = platform();
      const scope = formatScope(org);
      const fit = await planFit(db, outside.control, scope, outside.now(), access.caller.userId);
      if (!fit.over) throw new ActionError("invalid_input", "This organization already fits its plan; nothing to choose.");
      const result = await applyFit({ db, control: outside.control, mailer: outside.mailer, origin: outside.origin }, scope, keep, outside.now(), access.caller.userId);
      await publishOrg(db, outside, org.orgId);
      return { archived: result.archived.length, removed: result.removed.length, revoked: result.revoked.length };
    },
  }),

  startCheckout: orgAction({
    description:
      "A Polar checkout link to subscribe to a plan, charged in the organization's billing currency (listPlans). " +
      "Open it in a browser; the subscription applies when Polar confirms the payment.",
    role: "owner",
    input: z.object({ planId: z.enum(PAID_PLAN_IDS) }),
    run: async ({ planId }, { db, org, access, request }): Promise<{ readonly url: string }> => {
      if (access.caller.kind !== "member") throw new ActionError("forbidden", "Checkout needs a signed-in owner.");
      const [owner] = await db.select({ email: user.email }).from(user).where(eq(user.id, access.caller.userId)).limit(1);
      const { polar, origin, selfTracking } = platform();
      const { anonId, sessionId } = selfTracking.browser(request);
      const visitorRef = anonId ? formatVisitorRef(sessionId ? { anonId, sessionId } : { anonId }) : undefined;
      return { url: await checkoutUrl(db, polar, org, planId, owner?.email ?? "", origin, visitorRef) };
    },
  }),

  openBillingPortal: orgAction({
    description: "A Polar customer portal link: invoices, payment method, plan change and cancel.",
    role: "owner",
    input: z.object({}),
    run: async (_input, { org }): Promise<{ readonly url: string }> => ({
      url: await portalUrl(platform().polar, org.orgId),
    }),
  }),
};
