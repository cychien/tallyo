import { ensureActionQueryData } from "@parlor/client/react";
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";

import { activeOrg, setActiveOrg } from "../../org.js";

/**
 * Leaves a sign-in or sign-up page for the app in one step: the caller keeps its form up (busy)
 * while this loads what OrgGate and the destination's loaders need, then navigates. Without it the
 * form, then the panel, blank out one after the other before the next page appears.
 */
export function useEnterApp(): (href: string) => Promise<void> {
  const router = useRouter();
  return useCallback(
    async (href: string) => {
      const context = router.options.context;
      const orgs = await ensureActionQueryData(context, "listMyOrgs", {}).catch(() => []);
      if (orgs.length > 0) {
        if (!orgs.some((org) => org.id === activeOrg())) setActiveOrg(orgs[0]!.id);
        const url = new URL(href, window.location.origin);
        const search = router.options.parseSearch(url.search);
        await router.preloadRoute({ to: url.pathname, search } as Parameters<typeof router.preloadRoute>[0]).catch(() => undefined);
      }
      await router.navigate({ href, replace: true });
    },
    [router],
  );
}
