import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { DEMO_SITE_ID, demoAllows, IN_DEMO } from "../../demo.js";
import { AppShell } from "../../shell/app-shell.js";

export const Route = createFileRoute("/_org/_shell")({
  staticData: {
    description:
      "The app: a left sidebar (site switcher, the site's pages, pinned reports, site settings, settings, the account menu), the page, and the agent panel on the right.",
  },
  beforeLoad: ({ location }) => {
    if (IN_DEMO && !demoAllows(location.pathname)) throw redirect({ to: "/sites/$siteId", params: { siteId: DEMO_SITE_ID }, replace: true });
  },
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});
