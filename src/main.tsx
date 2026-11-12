import { createActionClient } from "@parlor/client";
import { FrameworkProvider } from "@parlor/client/react";
import { createParlorRouter, mount } from "@parlor/client/router";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";

import { auth } from "./auth/client.js";
import { activeOrg, adoptOrgFromUrl } from "./org.js";
import { routeTree } from "./routeTree.gen.js";
import { RouteError } from "./shell/route-error.js";

adoptOrgFromUrl();

const client = createActionClient({
  headers: async () => {
    const headers = new Headers(await auth.headers());
    const org = activeOrg();
    if (org) headers.set("x-tallyo-org", org);
    return headers;
  },
});
const router = createParlorRouter({ routeTree, client, defaultErrorComponent: RouteError });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

mount(document.getElementById("root")!, {
  router,
  element: (
    <StrictMode>
      <FrameworkProvider client={client} router={router} auth={auth}>
        <RouterProvider router={router} />
      </FrameworkProvider>
    </StrictMode>
  ),
});
