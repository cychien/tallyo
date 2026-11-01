import { asId, type KeyPrincipal } from "@parlor/core";
import type { Database } from "@parlor/data";
import type { KeyVerifier } from "@parlor/server";

import { API_KEY_PREFIX, verifyApiKey } from "./api-keys.js";
import { formatScope } from "./scope.js";

/**
 * D21 org API keys as Parlor key principals: `Bearer tly_live_...` is checked before any session
 * token, bound to its org's scope (Parlor refuses any other scope for it), and carries its role and
 * whether its owner let it run confirm-gated actions unattended.
 */
export function apiKeyVerifier(db: () => Database): KeyVerifier {
  return {
    prefix: API_KEY_PREFIX,
    verify: async (secret): Promise<KeyPrincipal | undefined> => {
      const key = await verifyApiKey(db(), secret);
      return (
        key && {
          kind: "key",
          keyId: asId("key", key.keyId),
          scope: formatScope({ kind: "org", orgId: key.orgId }),
          name: `API key "${key.name}"`,
          claims: { role: key.role, unattended: key.unattended },
        }
      );
    },
  };
}
