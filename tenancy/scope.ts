import { ActionError, type ActionContext, type Principal, type UserId } from "@parlor/core";
import type { Database } from "@parlor/data";
import type { ScopeResolver } from "@parlor/server";

import type { OrgId } from "./ids.js";
import { callerOf } from "./principal.js";
import type { Role } from "./roles.js";

/**
 * `ctx.scope` is the tenant: an org. It is also Parlor's sync stream key, so every member of an
 * org sees every write in it, from the UI, an agent or an API key. A signed-in user with no org
 * selected gets a user scope, where only user-level actions (list my orgs, create an org,
 * accept an invitation) work.
 */
export type Scope = OrgScope | UserScope | { readonly kind: "anonymous" };
export interface OrgScope {
  readonly kind: "org";
  readonly orgId: OrgId;
}
export interface UserScope {
  readonly kind: "user";
  readonly userId: UserId;
}

/** Picks the org for a signed-in member: the header, else `?org=` (MCP URLs), else their only org. */
export const ORG_HEADER = "x-tallyo-org";
export const ORG_QUERY = "org";

export function formatScope(scope: Scope): string {
  switch (scope.kind) {
    case "org":
      return `org:${scope.orgId}`;
    case "user":
      return `user:${scope.userId}`;
    case "anonymous":
      return "anonymous";
  }
}

export function parseScope(value: string): Scope {
  // TODO: inverse of formatScope; anything else is a bug upstream -> throw.
  void value;
  throw new Error("not implemented");
}

/**
 * The org the call runs in. Throws `invalid_input` with what to do when the caller has not
 * picked one, worded for an agent: list the orgs, then set the header or `?org=`.
 */
export function requireOrgScope(ctx: Pick<ActionContext, "scope">): OrgScope {
  // TODO: parseScope(ctx.scope); kind org -> it; user -> ActionError("invalid_input",
  // "Pick an organization: call listMyOrgs, then send x-tallyo-org (or ?org= on the MCP URL)");
  // anonymous -> ActionError("unauthenticated").
  void ctx;
  void ActionError;
  throw new Error("not implemented");
}

export interface Membership {
  readonly orgId: OrgId;
  readonly userId: UserId;
  readonly role: Role;
}

/**
 * The membership the scope resolver looked up for this request, so `authorize` does not query
 * it again. Keyed by the Request object Parlor hands to both.
 */
export const membershipOfRequest = new WeakMap<Request, Membership>();

export function createScopeResolver(db: () => Database): ScopeResolver {
  return async (request: Request, principal: Principal): Promise<string> => {
    // TODO:
    // const caller = callerOf(principal)
    // key       -> formatScope({ kind: "org", orgId: caller.orgId })   (a key is bound to its org;
    //              after D38 the framework asserts the resolver returns principal.scope)
    // anonymous -> "anonymous"
    // member    -> orgId = header ORG_HEADER ?? url searchParams ORG_QUERY
    //              ?? (memberships of caller.userId, if exactly one) ?? undefined
    //              none -> formatScope({ kind: "user", userId })
    //              else one query: membership (orgId, userId); missing -> ActionError("forbidden")
    //              membershipOfRequest.set(request, membership); return formatScope(org scope)
    void db;
    void request;
    void callerOf(principal);
    throw new Error("not implemented");
  };
}
