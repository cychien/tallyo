import { ActionError, type ActionContext, type Principal } from "@parlor/core";
import type { Database } from "@parlor/data";

import type { OrgId } from "./ids.js";
import { type Caller, callerOf } from "./principal.js";
import { type Role, atLeast } from "./roles.js";
import { membershipOfRequest, requireOrgScope } from "./scope.js";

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
  // TODO: key -> caller.role; member in an org scope -> membershipOfRequest.get(request)?.role
  // ?? (select role from memberships where scope and user_id); else undefined.
  void principal;
  void scope;
  void request;
  void db;
  void membershipOfRequest;
  throw new Error("not implemented");
}

/** The role check every org action runs before `run`, through `orgAction`/`siteAction`. */
export async function authorize(ctx: ActionContext, minimum: Role): Promise<OrgAccess> {
  // TODO:
  // const org = requireOrgScope(ctx); const caller = callerOf(ctx.principal)
  // const role = await roleOf(ctx.principal, ctx.scope, ctx.request, ctx.db)
  // undefined -> ActionError("forbidden", "Not a member of this organization")
  // !atLeast(role, minimum) -> ActionError("forbidden", `Needs the ${minimum} role in this organization`)
  void ctx;
  void minimum;
  void requireOrgScope;
  void callerOf;
  void atLeast;
  void ActionError;
  throw new Error("not implemented");
}
