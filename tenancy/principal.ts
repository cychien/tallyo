import type { Principal, UserId } from "@parlor/core";

import type { ApiKeyId, OrgId } from "./ids.js";
import type { KeyRole } from "./roles.js";
import { parseScope } from "./scope.js";

/**
 * Who is calling, in Tallyo's terms: the one place that reads Parlor principals, including the
 * first-class `key` principal API keys arrive as (D38, `key-verifier.ts`).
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
      /** The public demo's token (demo/identity.ts), which may call only `DEMO_ACTIONS`. */
      readonly demo: boolean;
    }
  | { readonly kind: "anonymous" };

export type KeyCaller = Extract<Caller, { kind: "key" }>;

export function callerOf(principal: Principal): Caller {
  switch (principal.kind) {
    case "anonymous":
      return { kind: "anonymous" };
    case "user":
      return { kind: "member", userId: principal.userId, via: "ui" };
    case "agent":
    case "host":
      return { kind: "member", userId: principal.userId, via: "agent" };
    case "key": {
      const scope = parseScope(principal.scope);
      if (scope.kind !== "org") throw new Error("A Tallyo key is always bound to an org");
      return {
        kind: "key",
        keyId: principal.keyId as string as ApiKeyId,
        orgId: scope.orgId,
        role: principal.claims.role as KeyRole,
        name: principal.name,
        unattended: principal.claims.unattended === true,
        demo: principal.claims.demo === true,
      };
    }
  }
}
