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
  const [chosen, setChosen] = useState(activeOrg);
  const valid = orgs.data?.some((org) => org.id === chosen) ?? false;
  const stale = refusesStoredOrg(orgs.error, chosen);

  useEffect(() => {
    if (!stale) return;
    setActiveOrg(null);
    setChosen(null);
    void queryClient.invalidateQueries();
  }, [stale, queryClient]);

  useEffect(() => {
    if (!orgs.data || orgs.data.length === 0 || valid) return;
    const first = orgs.data[0]!.id;
    setActiveOrg(first);
    setChosen(first);
    void queryClient.invalidateQueries();
  }, [orgs.data, valid, queryClient]);

  if (orgs.isPending || stale) return null;
  if (orgs.error) return <FormError error={orgs.error} />;
  if (orgs.data.length === 0) return <CreateOrgPage />;
  if (!valid) return null;
  return <>{children}</>;
}
