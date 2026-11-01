import { useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute, Link, Outlet } from "@tanstack/react-router";

import { t } from "../i18n/index.js";
import { reportSearchSchema } from "../report-view.js";
import { Badge } from "../ui.js";

/**
 * A site's pages share its header, its tabs and the report state in the URL (range, attribution,
 * filters), so moving between overview and rankings keeps the same view.
 */
export const Route = createFileRoute("/sites/$siteId")({
  staticData: {
    description: "A site's pages: overview, rankings, funnels, goals, saved reports and settings, under one header.",
  },
  validateSearch: reportSearchSchema,
  component: SiteLayout,
});

const TABS = [
  { to: "/sites/$siteId", label: "nav.overview", exact: true },
  { to: "/sites/$siteId/rankings", label: "nav.rankings", exact: false },
  { to: "/sites/$siteId/funnels", label: "nav.funnels", exact: false },
  { to: "/sites/$siteId/goals", label: "nav.goals", exact: false },
  { to: "/sites/$siteId/reports", label: "nav.reports", exact: false },
  { to: "/sites/$siteId/settings", label: "nav.settings", exact: false },
] as const;

function SiteLayout() {
  const { siteId } = Route.useParams();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{site.name}</h1>
          <span className="text-sm text-zinc-500">{site.domain}</span>
          {!site.collecting ? (
            <Link to="/billing" search={{ checkout: undefined }}>
              <Badge tone="amber">{t("sites.stopped")} · 查看帳單</Badge>
            </Link>
          ) : null}
        </div>
        <nav className="-mb-px flex gap-1 overflow-x-auto border-b border-zinc-200" aria-label="網站頁面">
          {TABS.map((tab) => (
            <Link
              key={tab.to}
              to={tab.to}
              params={{ siteId }}
              search={(previous) => previous}
              activeOptions={{ exact: tab.exact, includeSearch: false }}
              className="whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-sm text-zinc-600 hover:text-zinc-900"
              activeProps={{ className: "border-zinc-900 font-medium text-zinc-900" }}
            >
              {t(tab.label)}
            </Link>
          ))}
        </nav>
      </div>
      <Outlet />
    </div>
  );
}
