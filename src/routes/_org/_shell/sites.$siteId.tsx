import { ensureActionQueryData } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import { createFileRoute, notFound, Outlet, retainSearchParams, type SearchMiddleware } from "@tanstack/react-router";
import { useEffect } from "react";

import { redirectIfLocked } from "../../../features/billing/lock.js";
import { parseRange, type RangeValue, type ReportSearch, reportSearchSchema } from "../../../features/report/search.js";
import { activeOrg, setActiveOrg } from "../../../org.js";
import { SiteNotFound } from "../../../shell/not-found.js";

/** The range last shown in this tab, so a site page opened from elsewhere in it starts there; a new tab starts at 30 days. */
const RANGE_KEY = "tallyo.range";

function rememberedRange(): RangeValue | undefined {
  try {
    return parseRange(sessionStorage.getItem(RANGE_KEY));
  } catch {
    return undefined;
  }
}

const keepRange = retainSearchParams<ReportSearch>(["range"]);

/** Links between site pages keep the page's range; from outside them, the tab's last one. */
const rememberRange: SearchMiddleware<ReportSearch> = ({ search, next }) => {
  const remembered = (search as Partial<ReportSearch>).range === undefined ? rememberedRange() : undefined;
  return keepRange({ search: remembered ? { ...search, range: remembered } : search, next });
};

/**
 * A site's pages share the report state in the URL (range, attribution, filters), so moving
 * between overview, distribution and sources keeps the same view.
 */
export const Route = createFileRoute("/_org/_shell/sites/$siteId")({
  staticData: {
    description: "A site's pages: overview, distribution, sources, funnels, events and goals, saved reports and site settings.",
  },
  validateSearch: reportSearchSchema,
  search: { middlewares: [rememberRange] },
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
