import { asId, type KeyPrincipal } from "@parlor/core";
import type { Database } from "@parlor/data";
import type { KeyVerifier } from "@parlor/server";

import { DEMOS, DEMO_TOKEN_PREFIX, demoTokenFor } from "../demo/identity.js";
import { type Locale, LOCALES } from "../i18n/index.js";
import { API_KEY_PREFIX, sha256Hex, verifyApiKey } from "./api-keys.js";
import type { OrgId } from "./ids.js";
import { formatScope } from "./scope.js";

/**
 * D21 org API keys as Parlor key principals: `Bearer tly_live_...` is checked before any session
 * token, bound to its org's scope (Parlor refuses any other scope for it), and carries its role and
 * whether its owner let it run confirm-gated actions unattended. The demo proxy's tokens
 * (demo/identity.ts), one per demo store, are viewer keys of their store's org that no row backs.
 */
export function apiKeyVerifier(db: () => Database): KeyVerifier {
  return {
    prefix: API_KEY_PREFIX,
    verify: async (secret): Promise<KeyPrincipal | undefined> => {
      const demo = demoToken(process.env);
      if (demo !== undefined) {
        const hash = await sha256Hex(secret);
        for (const locale of LOCALES) if (hash === (await sha256Hex(demoTokenFor(demo, locale)))) return DEMO_PRINCIPALS[locale];
      }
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

function demoPrincipal(locale: Locale): KeyPrincipal {
  const demo = DEMOS[locale];
  return {
    kind: "key",
    keyId: asId("key", `key_demo${demo.tokenSuffix.replace("_", "")}`),
    scope: formatScope({ kind: "org", orgId: demo.orgId as OrgId }),
    name: "Tallyo demo",
    claims: { role: "viewer", unattended: false, demo: true },
  };
}

const DEMO_PRINCIPALS: Readonly<Record<Locale, KeyPrincipal>> = { "zh-TW": demoPrincipal("zh-TW"), "zh-CN": demoPrincipal("zh-CN"), en: demoPrincipal("en") };

export function demoToken(env: Readonly<Record<string, string | undefined>>): string | undefined {
  const token = env.DEMO_TOKEN;
  return token?.startsWith(DEMO_TOKEN_PREFIX) ? token : undefined;
}
