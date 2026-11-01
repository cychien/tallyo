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
import { billingAccounts } from "../schema/index.js";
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
      "The organization's plan, trial, current period, events used against the limit, and whether " +
      "collection is stopped and why. Reports stay readable when collection stops.",
    role: "viewer",
    input: z.object({}),
    reads: [billingAccounts],
    run: (_input, { db, org }): Promise<BillingSummary> => billingSummary(db, org),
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
    run: async ({ planId }, { org, access }): Promise<{ readonly url: string }> => {
      // TODO: customerEmail = the owner's email (member callers only; access.caller.kind === "member").
      void access;
      const { polar, origin } = platform();
      return { url: await checkoutUrl(polar, org.orgId, planId, "", origin) };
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
