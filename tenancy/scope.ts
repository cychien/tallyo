import { ActionError, type ActionContext, type Principal, type UserId } from "@parlor/core";
import type { Database } from "@parlor/data";
import type { ScopeResolver } from "@parlor/server";
import { and, eq } from "drizzle-orm";

import { memberships } from "../schema/orgs.js";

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

/**
 * Picks the org for a signed-in member: an inline agent's turn, which acts only in its
 * conversation's org, else the header, else `?org=` (MCP URLs), else their only org.
 */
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
  if (value === "anonymous") return { kind: "anonymous" };
  if (value.startsWith("org:")) return { kind: "org", orgId: value.slice(4) as OrgId };
  if (value.startsWith("user:")) return { kind: "user", userId: value.slice(5) as UserId };
  throw new Error(`Not a Tallyo scope: ${value}`);
}

/**
 * The org the call runs in. Throws `invalid_input` with what to do when the caller has not
 * picked one, worded for an agent: list the orgs, then set the header or `?org=`.
 */
export function requireOrgScope(ctx: Pick<ActionContext, "scope">): OrgScope {
  const scope = parseScope(ctx.scope);
  if (scope.kind === "org") return scope;
  if (scope.kind === "user") {
    throw new ActionError(
      "invalid_input",
      "Pick an organization: call listMyOrgs, then send its id as the x-tallyo-org header (or ?org= on the MCP URL).",
    );
  }
  throw new ActionError("unauthenticated", "Sign in first.");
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
    const caller = callerOf(principal);
    if (caller.kind === "key") return formatScope({ kind: "org", orgId: caller.orgId });
    if (caller.kind === "anonymous") return formatScope({ kind: "anonymous" });
    const turn = principal.kind === "agent" && principal.turn?.scope !== undefined ? parseScope(principal.turn.scope) : undefined;
    if (turn?.kind === "user" && turn.userId === caller.userId) return formatScope(turn);
    if (turn !== undefined && turn.kind !== "org") throw new ActionError("forbidden", "This turn belongs to another account.");
    const picked = turn?.orgId ?? request.headers.get(ORG_HEADER) ?? new URL(request.url).searchParams.get(ORG_QUERY);
    const rows = await db()
      .select({ scope: memberships.scope, role: memberships.role })
      .from(memberships)
      .where(
        picked
          ? and(eq(memberships.userId, caller.userId), eq(memberships.scope, formatScope({ kind: "org", orgId: picked as OrgId })))
          : eq(memberships.userId, caller.userId),
      )
      .limit(2);
    if (picked && rows.length === 0) throw new ActionError("forbidden", "Not a member of this organization.");
    if (rows.length !== 1) return formatScope({ kind: "user", userId: caller.userId });
    const org = parseScope(rows[0]!.scope) as OrgScope;
    membershipOfRequest.set(request, { orgId: org.orgId, userId: caller.userId, role: rows[0]!.role });
    return formatScope(org);
  };
}
