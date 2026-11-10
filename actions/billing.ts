import { ActionError } from "@parlor/core";
import { eq } from "drizzle-orm";
import { z } from "zod";

import {
  type BillingSummary,
  billingSummary,
  checkoutUrl,
  PAID_PLAN_IDS,
  type PlanId,
  PLANS,
  portalUrl,
} from "../billing/index.js";
import { platform } from "../platform/index.js";
import { billingAccounts, siteAvatars, sites, user } from "../schema/index.js";
import { orgAction } from "./define.js";

export interface PlanSummary {
  readonly id: PlanId;
  readonly label: string;
  readonly monthlyEvents: number;
  readonly retentionDays: number;
  readonly priceLabel: string;
}

export const billingActions = {
  getBilling: orgAction({
    description:
      "The organization's plan, trial, current period, events used against the limit and by site, and whether " +
      "collection is stopped and why. Usage is recounted every minute. Over the plan's limit, reports stay readable. " +
      "An org that stops paying (its trial ended, a renewal failed, its subscription ended) keeps its reports until " +
      "graceEndsAt; after that `locked` is true and every site tool is refused until an owner pays.",
    role: "viewer",
    input: z.object({}),
    reads: [billingAccounts, sites, siteAvatars],
    run: (_input, { db, org }): Promise<BillingSummary> => billingSummary(db, org, platform().now()),
  }),

  listPlans: orgAction({
    description: "The plans you can subscribe to, with their monthly event limits.",
    role: "viewer",
    input: z.object({}),
    run: (): readonly PlanSummary[] =>
      PAID_PLAN_IDS.map((id) => {
        const { label, monthlyEvents, retentionDays, priceLabel } = PLANS[id];
        return { id, label, monthlyEvents, retentionDays, priceLabel };
      }),
  }),

  startCheckout: orgAction({
    description:
      "A Polar checkout link to subscribe to a plan. Open it in a browser; the subscription " +
      "applies when Polar confirms the payment.",
    role: "owner",
    input: z.object({ planId: z.enum(PAID_PLAN_IDS) }),
    run: async ({ planId }, { db, org, access }): Promise<{ readonly url: string }> => {
      if (access.caller.kind !== "member") throw new ActionError("forbidden", "Checkout needs a signed-in owner.");
      const [owner] = await db.select({ email: user.email }).from(user).where(eq(user.id, access.caller.userId)).limit(1);
      const { polar, origin } = platform();
      return { url: await checkoutUrl(polar, org.orgId, planId, owner?.email ?? "", origin) };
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
