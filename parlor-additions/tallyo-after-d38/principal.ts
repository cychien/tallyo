// tenancy/principal.ts once Tallyo depends on the D38 release: `callerOf` reads the first-class key
// principal; `bridgedKeys` and the synthetic-agent branch go. Every reader of `Caller` is unchanged.
import type { Principal } from "@parlor/core";

import type { ApiKeyId, Caller, KeyRole, OrgId } from "../../tenancy/index.js";
import { parseScope } from "../../tenancy/index.js";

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
        orgId: scope.orgId as OrgId,
        role: principal.claims.role as KeyRole,
        name: principal.name,
        unattended: principal.claims.unattended === true,
      };
    }
  }
}
