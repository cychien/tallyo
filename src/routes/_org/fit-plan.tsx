import { ensureActionQueryData, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";

import { FitPlanPage } from "../../features/billing/fit-plan.js";
import { useCurrentOrg } from "../../lib/active-org.js";
import { activeOrg } from "../../org.js";

export const Route = createFileRoute("/_org/fit-plan")({
  staticData: {
    description:
      "After the organization moved to a smaller plan than its sites, members or a site's goals fit (the trial or a subscription ending in the Free plan, or a downgrade taking effect): " +
      "the owner picks the sites and members to keep and, on each site kept, its goals, at most the plan's limits, the suggestion preselected. The others are archived " +
      "(sites and goals, restorable by hand), removed (members, who get an email) or revoked (invitations). Owners land here until they choose; " +
      "after 3 days the suggestion is kept for them.",
  },
  loader: async ({ context }) => {
    const orgs = await ensureActionQueryData(context, "listMyOrgs", {});
    const org = orgs.find((candidate) => candidate.id === activeOrg()) ?? orgs[0];
    if (org?.role !== "owner") throw redirect({ to: "/", replace: true });
    await Promise.all([ensureActionQueryData(context, "getPlanFit", {}), ensureActionQueryData(context, "getBilling", {}), ensureActionQueryData(context, "getProfile", {})]);
  },
  component: FitPlan,
});

function FitPlan() {
  const org = useCurrentOrg();
  const { data: fit } = useActionSuspenseQuery("getPlanFit", {});
  const { data: billing } = useActionSuspenseQuery("getBilling", {});
  const { data: profile } = useActionSuspenseQuery("getProfile", {});
  if (!fit.over) return <Navigate to="/" replace />;
  return <FitPlanPage fit={fit} org={org} you={profile.id} canManageInPortal={billing.canManageInPortal} />;
}
