import { asId, type KeyPrincipal } from "@parlor/core";
import type { Database } from "@parlor/data";
import type { KeyVerifier } from "@parlor/server";

import { DEMO_ORG_ID, DEMO_TOKEN_PREFIX } from "../demo/identity.js";
import { API_KEY_PREFIX, sha256Hex, verifyApiKey } from "./api-keys.js";
import type { OrgId } from "./ids.js";
import { formatScope } from "./scope.js";

/**
 * D21 org API keys as Parlor key principals: `Bearer tly_live_...` is checked before any session
 * token, bound to its org's scope (Parlor refuses any other scope for it), and carries its role and
 * whether its owner let it run confirm-gated actions unattended. The demo proxy's token
 * (demo/identity.ts) is a viewer key of the demo org that no row backs.
 */
export function apiKeyVerifier(db: () => Database): KeyVerifier {
  return {
    prefix: API_KEY_PREFIX,
    verify: async (secret): Promise<KeyPrincipal | undefined> => {
      const demo = demoToken(process.env);
      if (demo !== undefined && (await sha256Hex(secret)) === (await sha256Hex(demo))) return DEMO_PRINCIPAL;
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

const DEMO_PRINCIPAL: KeyPrincipal = {
  kind: "key",
  keyId: asId("key", "key_demo"),
  scope: formatScope({ kind: "org", orgId: DEMO_ORG_ID as OrgId }),
  name: "Tallyo demo",
  claims: { role: "viewer", unattended: false, demo: true },
};

export function demoToken(env: Readonly<Record<string, string | undefined>>): string | undefined {
  const token = env.DEMO_TOKEN;
  return token?.startsWith(DEMO_TOKEN_PREFIX) ? token : undefined;
}
