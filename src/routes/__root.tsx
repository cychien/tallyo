import type { ParlorRouterContext } from "@parlor/client/router";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";

import { agentPanel } from "../agent/views.js";
import { withSignIn } from "../auth/sign-in-gate.js";
import { useSheetGestures } from "../components/ui/sheet-gesture.js";
import { Toaster } from "../components/ui/toast.js";
import { IN_DEMO } from "../demo.js";
import { useLocaleSync } from "../i18n/switch.js";

export const Route = createRootRouteWithContext<ParlorRouterContext>()({
  staticData: {
    description: "Tallyo. Signed-out visitors see sign-in, sign-up and password reset; everything else needs a session.",
    views: [agentPanel],
  },
  component: Root,
});

const Gated = withSignIn(SignedIn);

function SignedIn() {
  useLocaleSync();
  return <Outlet />;
}

function Root() {
  useSheetGestures();
  return (
    <>
      {IN_DEMO ? <Outlet /> : <Gated />}
      <Toaster />
    </>
  );
}
