import { createFileRoute, Outlet } from "@tanstack/react-router";

import { AppShell } from "../../shell/app-shell.js";

export const Route = createFileRoute("/_org/_shell")({
  staticData: {
    description:
      "The app: a left sidebar (site switcher, the site's pages, pinned reports, site settings, settings, the account menu), the page, and the agent panel on the right.",
  },
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});
