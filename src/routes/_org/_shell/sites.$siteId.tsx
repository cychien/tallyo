import { ensureActionQueryData } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import { createFileRoute, notFound, Outlet } from "@tanstack/react-router";

import { redirectIfLocked } from "../../../features/billing/lock.js";
import { reportSearchSchema } from "../../../features/report/search.js";
import { activeOrg, setActiveOrg } from "../../../org.js";
import { SiteNotFound } from "../../../shell/not-found.js";

/**
 * A site's pages share the report state in the URL (range, comparison, attribution, filters),
 * so moving between overview, distribution and sources keeps the same view.
 */
export const Route = createFileRoute("/_org/_shell/sites/$siteId")({
  staticData: {
    description: "A site's pages: overview, distribution, sources, funnels, events and goals, saved reports and site settings.",
  },
  validateSearch: reportSearchSchema,
  beforeLoad: ({ context }) => redirectIfLocked(context),
  loader: async ({ context, params }) => {
    try {
      return await ensureActionQueryData(context, "getSite", { siteId: params.siteId });
    } catch (error) {
      if ((error as { readonly code?: unknown }).code !== "not_found") return routeActionErrors()(error);
      const home = await ensureActionQueryData(context, "siteOrg", { siteId: params.siteId }).catch(() => null);
      if (home && home.orgId !== activeOrg()) return switchOrg(home.orgId);
      throw notFound();
    }
  },
  notFoundComponent: SiteNotFound,
  component: Outlet,
});

/** A link to a site in another of the person's organizations opens it there, as switching organizations does: a fresh load. */
function switchOrg(orgId: string): Promise<never> {
  setActiveOrg(orgId);
  window.location.reload();
  return new Promise(() => {});
}
