import { useActionMutation } from "@parlor/client/react";
import { useState } from "react";

import type { PaidPlanId } from "../../../billing/index.js";

const POLAR_DOWN = new Error("暫時連不上 Polar，請稍後再試");

/** Polar failing surfaces as an internal error; say what it means instead. */
function polarError(error: { readonly code: string } | null): unknown {
  return error?.code === "internal" ? POLAR_DOWN : error;
}

/** Polar's customer portal (plan change, payment method, invoices, cancel), opened in this tab. `from` names the trigger, so only it shows the spinner. */
export function usePortal() {
  const portal = useActionMutation("openBillingPortal");
  const [from, setFrom] = useState<string | null>(null);
  const pending = portal.isPending || portal.isSuccess;
  return {
    open: (trigger: string) => {
      setFrom(trigger);
      portal.mutate({}, { onSuccess: ({ url }) => window.location.assign(url) });
    },
    pending,
    opening: (trigger: string) => pending && from === trigger,
    error: polarError(portal.error),
  };
}

/** A Polar checkout for a plan; Polar sends the owner back to ?checkout=done. */
export function useCheckout() {
  const checkout = useActionMutation("startCheckout");
  return {
    start: (planId: PaidPlanId) => checkout.mutate({ planId }, { onSuccess: ({ url }) => window.location.assign(url) }),
    pending: checkout.isPending || checkout.isSuccess,
    startingPlan: checkout.isPending || checkout.isSuccess ? checkout.variables?.planId : undefined,
    error: polarError(checkout.error),
  };
}

export function scrollToPlans(): void {
  document.getElementById("plans")?.scrollIntoView({ behavior: "smooth", block: "start" });
}
