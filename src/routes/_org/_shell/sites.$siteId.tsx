import { ensureActionQueryData, useActionQuery } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import { createFileRoute, notFound, Outlet, retainSearchParams } from "@tanstack/react-router";
import { useEffect } from "react";

import { redirectIfLocked } from "../../../features/billing/lock.js";
import { parseRange, type RangeValue, type ReportSearch, rangeValueSchema, reportSearchSchema } from "../../../features/report/search.js";
import { activeOrg, setActiveOrg } from "../../../org.js";
import { keptRange } from "../../../shell/preferences.js";
import { SiteNotFound } from "../../../shell/not-found.js";

/** The range last shown in this tab, so a site page opened from elsewhere in it starts there. */
const RANGE_KEY = "tallyo.range";

function rememberedRange(): RangeValue | undefined {
  try {
    return parseRange(sessionStorage.getItem(RANGE_KEY));
  } catch {
    return undefined;
  }
}

/** Where a site page without a range starts: the tab's last range, else the one the person keeps, else 30 days. */
function startingRange(): RangeValue {
  return rememberedRange() ?? parseRange(keptRange.get()) ?? "30d";
}

const siteSearchSchema = reportSearchSchema.extend({ range: rangeValueSchema.catch(startingRange).default(startingRange) });

/**
 * A site's pages share the report state in the URL (range, attribution, filters), so moving
 * between overview, distribution and sources keeps the same view.
 */
export const Route = createFileRoute("/_org/_shell/sites/$siteId")({
  staticData: {
    description: "A site's pages: overview, distribution, sources, funnels, events and goals, saved reports and site settings.",
  },
  validateSearch: siteSearchSchema,
  search: { middlewares: [retainSearchParams<ReportSearch>(["range"])] },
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
  component: SiteLayout,
});

function SiteLayout() {
  const { range } = Route.useSearch();
  const kept = useActionQuery("getProfile", {}).data?.range;
  useEffect(() => {
    if (kept) keptRange.set(kept);
  }, [kept]);
  useEffect(() => {
    try {
      sessionStorage.setItem(RANGE_KEY, range);
    } catch {
      // Storage can be off (private modes); the range then only lives in the URL.
    }
  }, [range]);
  return <Outlet />;
}

/** A link to a site in another of the person's organizations opens it there, as switching organizations does: a fresh load. */
function switchOrg(orgId: string): Promise<never> {
  setActiveOrg(orgId);
  window.location.reload();
  return new Promise(() => {});
}
