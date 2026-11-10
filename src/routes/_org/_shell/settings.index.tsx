import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_org/_shell/settings/")({
  beforeLoad: () => {
    throw redirect({ to: "/settings/profile", replace: true });
  },
});
