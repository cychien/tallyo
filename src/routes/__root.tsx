import type { ParlorRouterContext } from "@parlor/client/router";
import { createRootRouteWithContext, Link, Outlet, useLocation } from "@tanstack/react-router";

import { agentPanel } from "../agent/views.js";
import { withSignIn } from "../auth/sign-in-gate.js";
import { HeaderActions } from "../header-actions.js";
import { t } from "../i18n/index.js";
import { OrgGate, OrgSwitcher } from "../org-gate.js";

export const Route = createRootRouteWithContext<ParlorRouterContext>()({
  staticData: {
    description: "The app shell: a header with the organization picker and the agent button, then the page.",
    views: [agentPanel],
  },
  component: withSignIn(Layout),
});

/** Pages a signed-in person opens before they belong to an org. */
const ORG_FREE = [/^\/invite\//, /^\/link$/];

function Layout() {
  const { pathname } = useLocation();
  const needsOrg = !ORG_FREE.some((pattern) => pattern.test(pathname));
  return (
    <div className="min-h-dvh bg-zinc-50 text-zinc-900">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3">
          <div className="flex items-center gap-4">
            <Link to="/" className="text-base font-semibold tracking-tight">
              {t("app.name")}
            </Link>
            {needsOrg ? <OrgSwitcher /> : null}
          </div>
          <div className="flex items-center gap-1">
            {needsOrg ? (
              <>
                <Link to="/org" className="rounded-md px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100" activeProps={{ className: "bg-zinc-100 text-zinc-900" }}>
                  {t("nav.org")}
                </Link>
                <Link to="/billing" search={{ checkout: undefined }} className="rounded-md px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100" activeProps={{ className: "bg-zinc-100 text-zinc-900" }}>
                  {t("nav.billing")}
                </Link>
              </>
            ) : null}
            <HeaderActions />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">
        {needsOrg ? (
          <OrgGate>
            <Outlet />
          </OrgGate>
        ) : (
          <Outlet />
        )}
      </main>
    </div>
  );
}
