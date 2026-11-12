import { useActionQuery } from "@parlor/client/react";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";

import { activeOrg, refusesStoredOrg, setActiveOrg } from "./org.js";
import { FormError } from "./components/ui/field.js";
import { CreateOrgPage } from "./features/onboarding/create-org.js";

/**
 * Pages below run in one org. The gate makes sure the browser picked one the user belongs to
 * (the x-tallyo-org header every call carries) before they render, and offers to create the
 * first org when there is none.
 */
export function OrgGate({ children }: { readonly children: ReactNode }) {
  const orgs = useActionQuery("listMyOrgs", {});
  const queryClient = useQueryClient();
  // Read the stored org each render: the create-org page stores its new org before this gate
  // re-renders, and judging by an older copy would unmount the next page while it loads.
  const [, rerender] = useState(0);
  // The org exists once created, but the page it was created on must not render in the meantime:
  // its shell would mount and, leaving, cancel requests the next page's loader shares.
  const [creating, setCreating] = useState(false);
  const chosen = activeOrg();
  const valid = orgs.data?.some((org) => org.id === chosen) ?? false;
  const stale = refusesStoredOrg(orgs.error, chosen);

  useEffect(() => {
    if (!stale) return;
    setActiveOrg(null);
    rerender((count) => count + 1);
    void queryClient.invalidateQueries();
  }, [stale, queryClient]);

  useEffect(() => {
    if (!orgs.data || orgs.data.length === 0 || valid) return;
    setActiveOrg(orgs.data[0]!.id);
    rerender((count) => count + 1);
    void queryClient.invalidateQueries();
  }, [orgs.data, valid, queryClient]);

  if (orgs.isPending || stale) return null;
  if (orgs.error) return <FormError error={orgs.error} />;
  if (orgs.data.length === 0 || creating) return <CreateOrgPage onCreatingChange={setCreating} />;
  if (!valid) return null;
  return <>{children}</>;
}
