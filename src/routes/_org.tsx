import { createFileRoute, Outlet } from "@tanstack/react-router";

import { OrgGate } from "../org-gate.js";

export const Route = createFileRoute("/_org")({
  staticData: {
    description: "Pages that run in one organization. Someone without an organization creates their first one here.",
  },
  component: () => (
    <OrgGate>
      <Outlet />
    </OrgGate>
  ),
});
