import { defineAgentView } from "@parlor/client";
import * as z from "zod/mini";

export const funnelView = defineAgentView({
  name: "funnel",
  description:
    "The funnels page. funnels lists the site's funnels (saved reports of one funnel chart with no funnelId); funnelId is the one shown, null when the site has none. " +
    "Set funnelId to show another funnel, or range (today, yesterday, 7d, 30d, 90d, this_month, last_month, 12mo, all_time) to change the period. " +
    "Filters are the site's shared report filters; with filters, the page also shows every visitor for comparison. Create, edit or delete funnels with saveReport, updateReport and deleteReport; " +
    "a funnel under the page's range and filters is saved as a report with saveReport and funnelId, and stays off this list.",
  schema: z.object({
    funnelId: z.nullable(z.string()),
    name: z.nullable(z.string()),
    range: z.string(),
    funnels: z.array(z.object({ id: z.string(), name: z.string(), steps: z.number() })),
  }),
  writable: ["funnelId", "range"],
});
