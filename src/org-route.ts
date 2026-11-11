import { actionQueryKey } from "@parlor/client";
import { ensureActionQueryData } from "@parlor/client/react";

import { activeOrg, refusesStoredOrg, setActiveOrg } from "./org.js";

type Context = Parameters<typeof ensureActionQueryData>[0];

/**
 * Settles the org this browser acts in before any page below loads its data, so no loader calls
 * an org action with no org (an account in several orgs, on a new device) or with one it is not
 * in (another account's, or one it was removed from). Forgets a refused org, then keeps the
 * remembered one if it is still the account's, else picks the first. With no org at all the
 * gate offers to create one. Signed out, or with the server down, it leaves the page to say so.
 */
export async function settleActiveOrg(context: Context): Promise<void> {
  const listMyOrgs = actionQueryKey("listMyOrgs", {});
  const orgs = await ensureActionQueryData(context, "listMyOrgs", {}).catch(async (error: unknown) => {
    if (!refusesStoredOrg(error, activeOrg())) return null;
    setActiveOrg(null);
    context.queryClient.removeQueries({ queryKey: listMyOrgs });
    return ensureActionQueryData(context, "listMyOrgs", {}).catch(() => null);
  });
  const stored = activeOrg();
  if (!orgs || orgs.length === 0 || orgs.some((org) => org.id === stored)) return;
  setActiveOrg(orgs[0]!.id);
  context.queryClient.removeQueries({ predicate: (query) => JSON.stringify(query.queryKey) !== JSON.stringify(listMyOrgs) });
}
