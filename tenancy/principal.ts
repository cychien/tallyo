import type { AgentPrincipal, Principal, UserId } from "@parlor/core";

import type { ApiKeyId, OrgId } from "./ids.js";
import type { KeyRole } from "./roles.js";

/**
 * Who is calling, in Tallyo's terms. This is the one place that knows how an API key shows up as
 * a Parlor principal, so the D38 switch from the bridge below to a first-class `key` principal
 * changes this file and `auth-keys.ts`, and nothing that reads a `Caller`.
 */
export type Caller =
  | {
      readonly kind: "member";
      readonly userId: UserId;
      /** `agent` for an MCP or inline agent acting for the user. */
      readonly via: "ui" | "agent";
    }
  | {
      readonly kind: "key";
      readonly keyId: ApiKeyId;
      readonly orgId: OrgId;
      readonly role: KeyRole;
      readonly name: string;
      /** The owner allowed this key to run confirm-gated actions without a person approving. */
      readonly unattended: boolean;
    }
  | { readonly kind: "anonymous" };

export type KeyCaller = Extract<Caller, { kind: "key" }>;

/**
 * Bridge for Parlor 0.3.3, which has no key principal: `auth-keys.ts` authenticates a key as a
 * synthetic `agent` principal and records what it verified here, keyed by that principal object,
 * which Parlor hands unchanged to the scope resolver and to every action's `ctx.principal`.
 * Removed when Tallyo moves to the D38 release.
 */
export const bridgedKeys = new WeakMap<AgentPrincipal, KeyCaller>();

export function callerOf(principal: Principal): Caller {
  switch (principal.kind) {
    case "anonymous":
      return { kind: "anonymous" };
    case "user":
      return { kind: "member", userId: principal.userId, via: "ui" };
    case "agent": {
      const key = bridgedKeys.get(principal);
      return key ?? { kind: "member", userId: principal.userId, via: "agent" };
    }
    case "host":
      return { kind: "member", userId: principal.userId, via: "agent" };
  }
}
