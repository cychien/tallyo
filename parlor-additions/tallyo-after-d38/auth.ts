// Tallyo's auth.ts once it depends on the D38 Parlor release: the key verifier moves into the
// provider, and tenancy/auth-keys.ts (the 0.3.3 bridge) is deleted.
import { betterAuthProvider, parlorAuth } from "@parlor/auth";
import { asId } from "@parlor/core";
import type { DatabaseHandle } from "@parlor/data";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import * as schema from "../../schema/index.js";
import { API_KEY_PREFIX, formatScope, verifyApiKey } from "../../tenancy/index.js";

export function createAuth(database: DatabaseHandle) {
  const options = parlorAuth({
    appName: process.env.PARLOR_APP_NAME ?? "Tallyo",
    signInPage: "/sign-in",
    emailAndPassword: { enabled: true },
  });
  return betterAuthProvider({
    options: { ...options, database: drizzleAdapter(database.db, { provider: "pg", schema }) },
    keys: {
      prefix: API_KEY_PREFIX,
      verify: async (secret) => {
        const key = await verifyApiKey(database.db, secret);
        return key && {
          kind: "key",
          keyId: asId("key", key.keyId),
          scope: formatScope({ kind: "org", orgId: key.orgId }),
          name: `API key "${key.name}"`,
          claims: { role: key.role, unattended: key.unattended },
        };
      },
    },
  });
}
