import { betterAuthProvider, parlorAuth } from "@parlor/auth";
import type { DatabaseHandle } from "@parlor/data";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import * as schema from "./schema/index.js";
import { withApiKeys } from "./tenancy/index.js";

export function createAuth(database: DatabaseHandle) {
  const options = parlorAuth({
    appName: process.env.PARLOR_APP_NAME ?? "Tallyo",
    signInPage: "/sign-in",
    emailAndPassword: { enabled: true },
  });
  const provider = betterAuthProvider({
    options: {
      ...options,
      database: drizzleAdapter(database.db, { provider: "pg", schema }),
      databaseHooks: { session: { create: { before: withoutSessionIp } } },
    },
  });
  return withApiKeys(provider, () => database.db);
}

/** A18: sessions never store the signed-in user's IP; rate limiting still reads it per request. */
export async function withoutSessionIp<T extends { ipAddress?: string | null | undefined }>(session: T) {
  return { data: { ...session, ipAddress: null } };
}
