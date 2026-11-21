import { createActionClient } from "@parlor/client";
import { FrameworkProvider } from "@parlor/client/react";
import { createParlorRouter, mount } from "@parlor/client/router";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";

import { HTML_LANG } from "../i18n/index.js";
import { auth } from "./auth/client.js";
import { announceDemoReady, DEMO_BASEPATH, demoApiUrl, IN_DEMO } from "./demo.js";
import { locale } from "./i18n/index.js";
import { adoptLocaleFromUrl } from "./i18n/switch.js";
import { activeOrg, adoptOrgFromUrl, orgScope } from "./org.js";
import { routeTree } from "./routeTree.gen.js";
import { startTracking, TrackedPerson, trackPublicPages } from "./lib/tracking.js";
import { preventFocusZoomOnIos } from "./lib/viewport.js";
import { RouteError } from "./shell/route-error.js";

preventFocusZoomOnIos();
adoptLocaleFromUrl();
document.documentElement.lang = HTML_LANG[locale];
if (!IN_DEMO) {
  adoptOrgFromUrl();
  void startTracking();
}

const client = IN_DEMO
  ? createActionClient({ baseUrl: demoApiUrl(), basePath: "" })
  : createActionClient({
      headers: async () => {
        const headers = new Headers(await auth.headers());
        const org = activeOrg();
        if (org) headers.set("x-tallyo-org", org);
        return headers;
      },
    });
const router = createParlorRouter({ routeTree, client, defaultErrorComponent: RouteError, ...(IN_DEMO ? { basepath: DEMO_BASEPATH } : {}) });

if (!IN_DEMO) trackPublicPages(router);

if (IN_DEMO) {
  const stop = router.subscribe("onResolved", () => {
    stop();
    announceDemoReady();
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

mount(document.getElementById("root")!, {
  router,
  element: (
    <StrictMode>
      {IN_DEMO ? (
        // No session and no sync connection: the demo reads through the website's cache and never holds the server open.
        <FrameworkProvider client={client} router={router} sync={false}>
          <RouterProvider router={router} />
        </FrameworkProvider>
      ) : (
        <FrameworkProvider client={client} router={router} auth={auth} scope={orgScope}>
          <TrackedPerson />
          <RouterProvider router={router} />
        </FrameworkProvider>
      )}
    </StrictMode>
  ),
});
