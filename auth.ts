import { type BetterAuthInstance, betterAuthProvider, parlorAuth } from "@parlor/auth";
import type { DatabaseHandle } from "@parlor/data";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";

import { PASSWORD_ERROR_CODES, type PasswordIdentity, type PasswordProblem, passwordProblem } from "./password.js";

import * as schema from "./schema/index.js";
import { apiKeyVerifier } from "./tenancy/index.js";

type Auth = ReturnType<typeof betterAuth<BetterAuthOptions>>;

let options: BetterAuthOptions | undefined;
let created: Auth | undefined;

/** Created on first use: Better Auth queries the database at once, and workerd allows no I/O while `server.ts` loads. */
function instance(): Auth {
  if (!options) throw new Error("createAuth() has not run in this process.");
  created ??= betterAuth(options);
  return created;
}

export function createAuth(database: DatabaseHandle) {
  const google = googleCredentials();
  options = {
    ...parlorAuth({
      appName: process.env.PARLOR_APP_NAME ?? "Tallyo",
      signInPage: "/sign-in",
      emailAndPassword: { enabled: true },
      ...(google ? { socialProviders: { google } } : {}),
      hooks: { before: enforcePasswordPolicy },
    }),
    database: drizzleAdapter(database.db, { provider: "pg", schema }),
    databaseHooks: { session: { create: { before: withoutSessionIp } } },
  };
  const deferred: BetterAuthInstance = {
    options,
    handler: (request) => instance().handler(request),
    api: { getSession: (input) => instance().api.getSession(input) },
    get $context() {
      return instance().$context as unknown as BetterAuthInstance["$context"];
    },
  };
  return betterAuthProvider({ keys: apiKeyVerifier(() => database.db), instance: deferred });
}

/** Better Auth's server API, for actions that act on the signed-in account (actions/account.ts). */
export function authApi(): Auth["api"] {
  return instance().api;
}

/** Google sign-in is on when both are set; the redirect URI is `<origin>/_parlor/auth/callback/google`. */
export function googleCredentials(env: NodeJS.ProcessEnv = process.env): { clientId: string; clientSecret: string } | undefined {
  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

const PASSWORD_ERROR_MESSAGES: Readonly<Record<PasswordProblem, string>> = {
  too_short: "The password is too short.",
  too_long: "The password is too long.",
  needs_mix: "The password needs letters and a number or symbol.",
  contains_identity: "The password must not contain your name or email.",
  too_common: "The password is too common or easy to guess.",
};

/** Every path that sets a password, browser or server API alike, goes through password.ts's policy. */
const enforcePasswordPolicy = createAuthMiddleware(async (ctx) => {
  const body = (ctx.body ?? {}) as Record<string, unknown>;
  let password: unknown;
  let identity: PasswordIdentity = {};
  if (ctx.path === "/sign-up/email") {
    password = body.password;
    identity = { email: stringOrNull(body.email), name: stringOrNull(body.name) };
  } else if (ctx.path === "/change-password" || ctx.path === "/set-password" || ctx.path === "/reset-password") {
    password = body.newPassword;
    const session = ctx.path === "/reset-password" ? null : await getSessionFromCtx(ctx).catch(() => null);
    if (session) identity = { email: session.user.email, name: session.user.name };
  } else {
    return;
  }
  if (typeof password !== "string") return;
  const problem = passwordProblem(password, identity);
  if (problem) throw new APIError("BAD_REQUEST", { code: PASSWORD_ERROR_CODES[problem], message: PASSWORD_ERROR_MESSAGES[problem] });
});

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** A18: sessions never store the signed-in user's IP; rate limiting still reads it per request. */
export async function withoutSessionIp<T extends { ipAddress?: string | null | undefined }>(session: T) {
  return { data: { ...session, ipAddress: null } };
}
