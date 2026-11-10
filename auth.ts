import { type BetterAuthInstance, betterAuthProvider, parlorAuth } from "@parlor/auth";
import type { DatabaseHandle } from "@parlor/data";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { emailOTP } from "better-auth/plugins/email-otp";
import { eq } from "drizzle-orm";

import { LINK_NEEDS_VERIFICATION, linksByItself, pendingLinkToken } from "./linking.js";
import { PASSWORD_ERROR_CODES, type PasswordIdentity, type PasswordProblem, passwordProblem } from "./password.js";
import { platform } from "./platform/index.js";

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
      emailAndPassword: {
        enabled: true,
        sendResetPassword: async ({ user, url }) => mailLater(resetPasswordMail(user.email, url)),
        resetPasswordTokenExpiresIn: RESET_TTL_S,
        revokeSessionsOnPasswordReset: true,
        // The reset link reached this inbox, so the address is proven.
        onPasswordReset: async ({ user }) => void (await database.db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, user.id))),
      },
      ...(google ? { socialProviders: { google } } : {}),
      // Our own rule decides an implicit link (linking.ts), so Better Auth's local-verification gate steps aside for it.
      account: { accountLinking: { enabled: true, requireLocalEmailVerified: false } },
      user: { validateUserInfo: gateGoogleLink },
      plugins: [
        emailOTP({
          otpLength: 6,
          expiresIn: CODE_TTL_S,
          allowedAttempts: 5,
          disableSignUp: true,
          sendVerificationOTP: async ({ email, otp }) => mailLater(codeMail(email, otp)),
        }),
      ],
      hooks: { before: enforcePasswordPolicy },
    }),
    database: drizzleAdapter(database.db, { provider: "pg", schema }),
    databaseHooks: {
      session: { create: { before: withoutSessionIp } },
      account: { create: { after: noteGoogleLinked } },
    },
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

const RESET_TTL_S = 3600;
const CODE_TTL_S = 600;
/** Read once by the app after a sign-in that linked Google to an existing account, to say so. */
const LINKED_COOKIE = "tallyo_linked";

/**
 * Google joining an account it did not create: auto-linked only when linking.ts allows, else stopped
 * with a short-lived token naming the account, so the sign-in page can ask for its password or a code.
 * A signed-in account linking Google itself has already proved it is the owner.
 */
const gateGoogleLink: NonNullable<NonNullable<BetterAuthOptions["user"]>["validateUserInfo"]> = async ({ user, source }, ctx) => {
  if (source.action !== "link-account" || source.oauth?.providerId !== "google" || typeof user.id !== "string") return undefined;
  const session = await getSessionFromCtx(ctx).catch(() => null);
  if (session?.user.id === user.id) return undefined;
  const [local, accounts] = await Promise.all([ctx.context.internalAdapter.findUserById(user.id), ctx.context.internalAdapter.findAccounts(user.id)]);
  const credential = accounts.find((account) => account.providerId === "credential");
  const hostedDomain = source.oauth.profile?.hd;
  const googleAccountId = source.oauth.profile?.sub;
  const allowed = linksByItself({
    email: typeof user.email === "string" ? user.email : "",
    googleVerified: user.emailVerified === true,
    hostedDomain: typeof hostedDomain === "string" ? hostedDomain : null,
    localVerified: local?.emailVerified === true,
    passwordChangedAt: credential ? credential.updatedAt : null,
    now: new Date(),
  });
  if (allowed) return undefined;
  const link = { userId: user.id, googleAccountId: typeof googleAccountId === "string" ? googleAccountId : null, googleVerified: user.emailVerified === true };
  return { error: LINK_NEEDS_VERIFICATION, errorDescription: await pendingLinkToken(link, ctx.context.secret) };
};

type AccountCreated = NonNullable<NonNullable<NonNullable<NonNullable<BetterAuthOptions["databaseHooks"]>["account"]>["create"]>["after"]>;

const noteGoogleLinked: AccountCreated = async (account, ctx) => {
  if (account.providerId !== "google" || !ctx) return;
  const accounts = await ctx.context.internalAdapter.findAccounts(account.userId);
  if (!accounts.some((other) => other.providerId === "credential")) return;
  ctx.setCookie(LINKED_COOKIE, "google", { path: "/", maxAge: 600, sameSite: "lax", secure: ctx.context.baseURL.startsWith("https:") });
};

interface Mail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

/** Sent after the response: waiting on the mailer would let response times tell which addresses have accounts. */
function mailLater(mail: Mail): void {
  platform().background(
    platform()
      .mailer.send({ to: [mail.to], subject: mail.subject, text: mail.text })
      .catch((error: unknown) => console.error(JSON.stringify({ event: "mail_failed", subject: mail.subject, error: String(error) }))),
  );
}

export function resetPasswordMail(to: string, url: string): Mail {
  return {
    to,
    subject: "重設你的 Tallyo 密碼",
    text: `有人要求重設這個 Email 在 Tallyo 的密碼。按下面的連結設定新密碼，連結 1 小時內有效：\n\n${url}\n\n如果不是你，可以忽略這封信，你的密碼不會改變。`,
  };
}

export function codeMail(to: string, code: string): Mail {
  return {
    to,
    subject: `你的 Tallyo 驗證碼：${code}`,
    text: `你的驗證碼是 ${code}，10 分鐘內有效。\n\n如果不是你本人在登入 Tallyo，可以忽略這封信。`,
  };
}

/**
 * Joins the Google identity a stopped sign-in already proved to the account that has now proved
 * itself, so the person need not sign in with Google again. False when that identity belongs to
 * another account.
 */
export async function joinGoogleIdentity(userId: string, googleAccountId: string, googleVerified: boolean): Promise<boolean> {
  const context = await instance().$context;
  const existing = await context.internalAdapter.findAccountByKey({ providerId: "google", accountId: googleAccountId });
  if (existing && existing.userId !== userId) return false;
  if (!existing) await context.internalAdapter.linkAccount({ userId, providerId: "google", accountId: googleAccountId });
  // Google vouched for the address and the account proved itself, as Better Auth's own linking concludes.
  if (googleVerified) await context.internalAdapter.updateUser(userId, { emailVerified: true });
  return true;
}

/** The secret Better Auth signs and encrypts with, for actions that read its tokens. */
export async function authSecret(): Promise<string> {
  return (await instance().$context).secret;
}
