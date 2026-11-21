import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_org/_shell/sites/$siteId/settings/")({
  staticData: { description: "Redirects to the site's general settings." },
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/sites/$siteId/settings/general", params, replace: true });
  },
});
