import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_org/_shell/org")({
  staticData: { description: "Redirects to the organization's members in the settings." },
  beforeLoad: () => {
    throw redirect({ to: "/settings/members", replace: true });
  },
});
