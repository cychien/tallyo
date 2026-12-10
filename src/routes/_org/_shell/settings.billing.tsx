import { ensureActionQueryData, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute, Navigate } from "@tanstack/react-router";

import { paceOf } from "../../../features/billing/pace.js";
import { CurrentPlanCard, TrialHero } from "../../../features/billing/plan.js";
import { PlanChange, PlanPicker } from "../../../features/billing/plans.js";
import { UsageCard } from "../../../features/billing/usage.js";
import { Notice } from "../../../components/ui/feedback.js";
import { SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { messages } from "../../../i18n/index.js";
import { useCurrentOrg } from "../../../lib/active-org.js";
import { PREVIEW, previewOff } from "../../../lib/preview.js";

const m = messages({
  "zh-TW": { title: "方案與帳單", description: "{org}的訂閱與用量。只有擁有者可以訂閱或變更方案。" },
  "zh-CN": { title: "方案与账单", description: "{org}的订阅与用量。只有所有者可以订阅或变更方案。" },
  en: { title: "Plan & billing", description: "{org}'s subscription and usage. Only owners can subscribe or change plans." },
});

export const Route = createFileRoute("/_org/_shell/settings/billing")({
  staticData: {
    description:
      "The organization's plan and usage: the trial, the Free plan or the subscription, events this period against the plan's limit with a projection to the period's end " +
      "and each site's share, sites and members against the plan's limits, whether collection is stopped and why, and the plans with one recommended from the usage pace. " +
      "Owners subscribe through a Polar checkout and manage the subscription (plan change from the next period, payment method, invoices, cancel) in Polar's portal.",
  },
  validateSearch: (search: Record<string, unknown>): { readonly checkout?: string | undefined } => (typeof search.checkout === "string" ? { checkout: search.checkout } : {}),
  loader: ({ context }) =>
    Promise.all([
      ensureActionQueryData(context, "getBilling", {}),
      ensureActionQueryData(context, "listPlans", {}),
    ]),
  component: Billing,
});

function Billing() {
  const { checkout } = Route.useSearch();
  const org = useCurrentOrg();
  const checkoutDone = checkout === "done";
  const { data: billing } = useActionSuspenseQuery("getBilling", {}, checkoutDone ? { refetchInterval: 5000 } : undefined);
  const { data: plans } = useActionSuspenseQuery("listPlans", {});
  const isOwner = org.role === "owner";
  const subscribed = billing.status === "active" || billing.status === "past_due";
  const pace = paceOf(billing, Date.now());
  if (billing.fit.over && isOwner) return <Navigate to="/fit-plan" replace />;
  return (
    <>
      <SettingsPaneHeader title={m("title")} description={m("description", { org: org.name })} />
      {PREVIEW ? <Notice className="mb-4">{previewOff("billing")}</Notice> : null}
      {billing.status === "trialing" ? (
        <TrialHero billing={billing} />
      ) : (
        <CurrentPlanCard billing={billing} plans={plans} isOwner={isOwner} />
      )}
      <UsageCard billing={billing} pace={pace} />
      {subscribed ? <PlanChange billing={billing} plans={plans} isOwner={isOwner} /> : <PlanPicker plans={plans} limits={billing.limits} pace={pace} isOwner={isOwner} />}
    </>
  );
}
