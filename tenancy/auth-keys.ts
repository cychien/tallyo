import { type AgentPrincipal, asId } from "@parlor/core";
import type { Database } from "@parlor/data";
import { AuthFailure, type AuthProvider } from "@parlor/server";

import { looksLikeApiKey, verifyApiKey } from "./api-keys.js";
import { bridgedKeys } from "./principal.js";

/**
 * The seam that lets API keys work on Parlor 0.3.3 (D38 not yet released): wraps the Better Auth
 * provider and claims `Authorization: Bearer tly_live_...` before it does. 0.3.3 would read such a
 * bearer as a session token and fail it.
 *
 * The key becomes a synthetic `agent` principal (`grantId` and `userId` = `tallyo-key:<id>`), which
 * Parlor admits on `/_parlor/actions` and `/_parlor/mcp`, with source `mcp`; confirm-gated actions
 * then answer `confirmation_unavailable`, the safe default until the D38 confirmation policy lands.
 * `principal.ts` records the verified key against that principal object for `callerOf`.
 *
 * After D38 this file shrinks to the `keys` option of `betterAuthProvider` (parlor-additions/).
 */
export function withApiKeys(inner: AuthProvider, db: () => Database): AuthProvider {
  // betterAuthProvider returns a plain object of closures, so a spread keeps every member.
  return {
    ...inner,
    authenticate: async (request) => {
      const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
      if (bearer === undefined || !looksLikeApiKey(bearer)) return inner.authenticate(request);
      const key = await verifyApiKey(db(), bearer);
      if (!key) throw new AuthFailure("invalid", "The API key is invalid or revoked.");
      const principal: AgentPrincipal = {
        kind: "agent",
        userId: asId("user", `tallyo-key:${key.keyId}`),
        grantId: asId("grant", `tallyo-key:${key.keyId}`),
        agent: { name: `API key "${key.name}"`, verified: true },
      };
      bridgedKeys.set(principal, key);
      return principal;
    },
  };
}
