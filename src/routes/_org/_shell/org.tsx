import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_org/_shell/org")({
  beforeLoad: () => {
    throw redirect({ to: "/settings/members", replace: true });
  },
});
