import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_org/_shell/settings/")({
  staticData: { description: "Redirects to the profile settings." },
  beforeLoad: () => {
    throw redirect({ to: "/settings/profile", replace: true });
  },
});
