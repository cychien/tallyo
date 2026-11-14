import type { ParlorRouterContext } from "@parlor/client/router";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";

import { agentPanel } from "../agent/views.js";
import { withSignIn } from "../auth/sign-in-gate.js";
import { Toaster } from "../components/ui/toast.js";
import { IN_DEMO } from "../demo.js";

export const Route = createRootRouteWithContext<ParlorRouterContext>()({
  staticData: {
    description: "Tallyo. Signed-out visitors see sign-in, sign-up and password reset; everything else needs a session.",
    views: [agentPanel],
  },
  component: Root,
});

const Gated = withSignIn(() => <Outlet />);

function Root() {
  return (
    <>
      {IN_DEMO ? <Outlet /> : <Gated />}
      <Toaster />
    </>
  );
}
