import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old address, still in Polar's checkout return URL and in collection notices. */
export const Route = createFileRoute("/_org/_shell/billing")({
  staticData: { description: "Redirects to plan and billing in the settings." },
  validateSearch: (search: Record<string, unknown>) => ({ checkout: typeof search.checkout === "string" ? search.checkout : undefined }),
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/settings/billing", search, replace: true });
  },
});
