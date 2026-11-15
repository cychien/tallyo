import { ensureActionQueryData, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute, Navigate } from "@tanstack/react-router";

import { lockedNow } from "../../../features/billing/lock.js";
import { LockedPage } from "../../../features/billing/locked.js";
import { messages } from "../../../i18n/index.js";
import { useCurrentOrg } from "../../../lib/active-org.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({ "zh-TW": { title: "報表已暫停使用" }, en: { title: "Reports are paused" } });

/** Rechecks while it is open, so a payment made elsewhere (or by another owner) brings the reports back. */
const RECHECK_MS = 15_000;

export const Route = createFileRoute("/_org/_shell/locked")({
  staticData: {
    description:
      "Shown in place of a site's pages once the organization stopped paying and its grace period is over: why its reports are locked, " +
      "and what unlocks them. Owners choose a plan (or update the payment method after a failed renewal); other members see who the owners are. " +
      "Settings and members stay open.",
  },
  loader: ({ context }) =>
    Promise.all([
      ensureActionQueryData(context, "getBilling", {}),
      ensureActionQueryData(context, "listPlans", {}),
      ensureActionQueryData(context, "listMembers", {}),
      ensureActionQueryData(context, "listSites", {}),
    ]),
  component: Locked,
});

function Locked() {
  const org = useCurrentOrg();
  const { data: billing } = useActionSuspenseQuery("getBilling", {}, { refetchInterval: RECHECK_MS });
  const { data: plans } = useActionSuspenseQuery("listPlans", {});
  const { data: members } = useActionSuspenseQuery("listMembers", {});
  const { data: sites } = useActionSuspenseQuery("listSites", {});
  if (!lockedNow(billing, Date.now())) return <Navigate to="/" replace />;
  return (
    <Page>
      <PageHeader title={m("title")} />
      <LockedPage org={org} billing={billing} plans={plans} members={members} siteCount={sites.length} isOwner={org.role === "owner"} />
    </Page>
  );
}
