import { ActionError, type ActionContext, type Principal } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, eq } from "drizzle-orm";

import { memberships } from "../schema/orgs.js";
import type { OrgId } from "./ids.js";
import { type Caller, callerOf } from "./principal.js";
import { type Role, atLeast } from "./roles.js";
import { membershipOfRequest, parseScope, requireOrgScope } from "./scope.js";

/** What an org-scoped action knows about who is calling, after the role check passed. */
export interface OrgAccess {
  readonly orgId: OrgId;
  readonly role: Role;
  readonly caller: Exclude<Caller, { kind: "anonymous" }>;
}

/**
 * The caller's role in the org `scope` names, or undefined outside an org or without a membership.
 * The one role lookup: `authorize` and the D38 tool filter both call it. A member's role comes
 * from the membership the scope resolver already loaded for this request (one query per request,
 * not per check); a key's role is on the key; an in-process call without a request queries.
 */
export async function roleOf(
  principal: Principal,
  scope: string,
  request: Request | undefined,
  db: Database,
): Promise<Role | undefined> {
  const caller = callerOf(principal);
  const parsed = parseScope(scope);
  if (parsed.kind !== "org") return undefined;
  if (caller.kind === "key") return caller.orgId === parsed.orgId ? caller.role : undefined;
  if (caller.kind !== "member") return undefined;
  const known = request ? membershipOfRequest.get(request) : undefined;
  if (known && known.orgId === parsed.orgId && known.userId === caller.userId) return known.role;
  const [row] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.scope, scope), eq(memberships.userId, caller.userId)))
    .limit(1);
  return row?.role;
}

/** The role check every org action runs before `run`, through `orgAction`/`siteAction`. */
export async function authorize(ctx: ActionContext, minimum: Role): Promise<OrgAccess> {
  const org = requireOrgScope(ctx);
  const caller = callerOf(ctx.principal);
  if (caller.kind === "anonymous") throw new ActionError("unauthenticated", "Sign in first.");
  const role = await roleOf(ctx.principal, ctx.scope, ctx.request, ctx.db as Database);
  if (role === undefined) throw new ActionError("forbidden", "Not a member of this organization.");
  if (!atLeast(role, minimum)) throw new ActionError("forbidden", `Needs the ${minimum} role in this organization.`);
  return { orgId: org.orgId, role, caller };
}
