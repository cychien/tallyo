import { ensureActionQueryData } from "@parlor/client/react";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { activeOrg } from "../../../org.js";
import { keptRange, lastSite } from "../../../shell/preferences.js";

/** / opens the site used last, else the first site, else onboarding's add-a-site step. */
export const Route = createFileRoute("/_org/_shell/")({
  staticData: {
    description: "Opens the site used last in this browser, the first site, or adding a first site.",
  },
  loader: async ({ context }) => {
    // Without an org the gate shows creating one, and there are no sites to ask for.
    if (!activeOrg()) return;
    const [sites, profile] = await Promise.all([ensureActionQueryData(context, "listSites", {}), ensureActionQueryData(context, "getProfile", {})]);
    if (profile.range) keptRange.set(profile.range);
    const remembered = lastSite.get();
    const site = sites.find((candidate) => candidate.id === remembered) ?? sites[0];
    if (!site) throw redirect({ to: "/onboarding/site" });
    throw redirect({ to: "/sites/$siteId", params: { siteId: site.id } });
  },
});
