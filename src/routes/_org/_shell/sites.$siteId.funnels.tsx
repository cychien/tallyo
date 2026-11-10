import { ensureActionQueryData } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";

import { FunnelsPage } from "../../../features/funnels/funnels-page.js";
import { funnelView } from "../../../features/funnels/view.js";

export const Route = createFileRoute("/_org/_shell/sites/$siteId/funnels")({
  staticData: {
    description:
      "A site's saved funnels: pick one to see, for the range and filters, how many people reached each of its 2 to 8 steps in order within its window (goals, pages or events), " +
      "the drop-off between steps, the overall conversion (against every visitor when filtered) and the median time between steps. Admins create, edit and delete funnels here.",
    views: [funnelView],
  },
  validateSearch: z.object({ funnel: z.string().optional().catch(undefined) }),
  loader: ({ context, params }) =>
    Promise.all([ensureActionQueryData(context, "listReports", { siteId: params.siteId }), ensureActionQueryData(context, "listGoals", { siteId: params.siteId })]),
  component: Funnels,
});

function Funnels() {
  const { siteId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return <FunnelsPage siteId={siteId} search={search} onChange={(patch) => void navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true })} />;
}
