import { useActionQuery, useActionSuspenseQuery } from "@parlor/client/react";

import { activeOrg } from "../org.js";
import type { Role } from "./roles.js";

/** The org the UI acts in, with the signed-in member's role; undefined while loading. */
export function useActiveOrg() {
  const orgs = useActionQuery("listMyOrgs", {});
  return orgs.data?.find((org) => org.id === activeOrg()) ?? orgs.data?.[0];
}

/** Whether the member may change the org's data (admin or owner). False until known. */
export function useCanAdmin(): boolean {
  const org = useActiveOrg();
  return org !== undefined && org.role !== "viewer";
}

export interface CurrentOrg {
  readonly id: string;
  readonly name: string;
  readonly avatar: string | null;
  readonly role: Role;
}

/** The org this browser acts in and your role there, for pages inside the org gate (which guarantees one). */
export function useCurrentOrg(): CurrentOrg {
  const { data: orgs } = useActionSuspenseQuery("listMyOrgs", {});
  return orgs.find((org) => org.id === activeOrg()) ?? orgs[0]!;
}

export function canAdmin(role: Role): boolean {
  return role !== "viewer";
}
