import { ensureActionQueryData, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { BillingBanner } from "../../../features/billing/notices.js";
import { paceOf } from "../../../features/billing/pace.js";
import { CurrentPlanCard, TrialHero } from "../../../features/billing/plan.js";
import { PlanChange, PlanPicker } from "../../../features/billing/plans.js";
import { UsageCard } from "../../../features/billing/usage.js";
import { SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { useCurrentOrg } from "../../../lib/active-org.js";

export const Route = createFileRoute("/_org/_shell/settings/billing")({
  staticData: {
    description:
      "The organization's plan and usage: the trial or the subscription, events this period against the plan's limit with a projection to the period's end " +
      "and each site's share, whether collection is stopped and why, and the plans with one recommended from the usage pace. " +
      "Owners subscribe through a Polar checkout and manage the subscription (plan change from the next period, payment method, invoices, cancel) in Polar's portal.",
  },
  validateSearch: (search: Record<string, unknown>): { readonly checkout?: string | undefined } => (typeof search.checkout === "string" ? { checkout: search.checkout } : {}),
  loader: ({ context }) =>
    Promise.all([
      ensureActionQueryData(context, "getBilling", {}),
      ensureActionQueryData(context, "listPlans", {}),
      ensureActionQueryData(context, "listSites", {}),
      ensureActionQueryData(context, "listMembers", {}),
    ]),
  component: Billing,
});

function Billing() {
  const { checkout } = Route.useSearch();
  const org = useCurrentOrg();
  const checkoutDone = checkout === "done";
  const { data: billing } = useActionSuspenseQuery("getBilling", {}, checkoutDone ? { refetchInterval: 5000 } : undefined);
  const { data: plans } = useActionSuspenseQuery("listPlans", {});
  const { data: sites } = useActionSuspenseQuery("listSites", {});
  const { data: members } = useActionSuspenseQuery("listMembers", {});
  const isOwner = org.role === "owner";
  const subscribed = billing.status === "active" || billing.status === "past_due";
  const pace = paceOf(billing, Date.now());
  return (
    <>
      <SettingsPaneHeader title="方案與帳單" description={`${org.name}的訂閱與用量。只有擁有者可以訂閱或變更方案。`} />
      <BillingBanner billing={billing} isOwner={isOwner} checkoutDone={checkoutDone} />
      {billing.status === "trialing" ? (
        <TrialHero billing={billing} />
      ) : (
        <CurrentPlanCard billing={billing} plans={plans} siteCount={sites.length} memberCount={members.length} isOwner={isOwner} />
      )}
      <UsageCard billing={billing} pace={pace} />
      {subscribed ? <PlanChange billing={billing} plans={plans} isOwner={isOwner} /> : <PlanPicker plans={plans} pace={pace} isOwner={isOwner} />}
    </>
  );
}
