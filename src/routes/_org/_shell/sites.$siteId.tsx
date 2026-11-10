import { ensureActionQueryData } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import { createFileRoute, Outlet } from "@tanstack/react-router";

import { reportSearchSchema } from "../../../features/report/search.js";

/**
 * A site's pages share the report state in the URL (range, comparison, attribution, filters),
 * so moving between overview, distribution and sources keeps the same view.
 */
export const Route = createFileRoute("/_org/_shell/sites/$siteId")({
  staticData: {
    description: "A site's pages: overview, distribution, sources, funnels, events and goals, saved reports and site settings.",
  },
  validateSearch: reportSearchSchema,
  loader: ({ context, params }) => ensureActionQueryData(context, "getSite", { siteId: params.siteId }).catch(routeActionErrors()),
  component: Outlet,
});
