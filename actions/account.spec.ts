import { fileURLToPath } from "node:url";

import { type ActionClient, createActionClient } from "@parlor/client";
import type { ActionsOf } from "@parlor/core/registry";
import { createDatabase, type DatabaseHandle } from "@parlor/data";
import { createServer, type FrameworkServer } from "@parlor/server";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";

import { createAuth, googleCredentials } from "../auth.js";
import { pendingLinkToken } from "../linking.js";
import { overridePlatform } from "../platform/index.js";
import { tallyoRoutes } from "../platform/routes.js";
import { account, user } from "../schema/index.js";
import { createScopeResolver } from "../tenancy/index.js";
import { registry } from "./index.js";

/**
 * The account actions that go through Better Auth itself, so they run against the real Better
 * Auth on the app's tables: sessions are cookies from its own sign-up and sign-in endpoints.
 */
const ORIGIN = "http://localhost:5199";
const SECRET = "a-test-secret-that-is-long-enough-for-better-auth";
let server: FrameworkServer;
let database: DatabaseHandle;
const mails: { readonly to: readonly string[]; readonly subject: string; readonly text: string }[] = [];
const sending: Promise<unknown>[] = [];
let restorePlatform: () => void = () => {};

beforeAll(async () => {
  process.env.PARLOR_ORIGIN = ORIGIN;
  process.env.BETTER_AUTH_SECRET = SECRET;
  restorePlatform = overridePlatform({ mailer: { send: async (mail) => void mails.push(mail) }, background: (work) => void sending.push(work) });
  database = await createDatabase({ dataDir: "memory://", migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)) });
  server = createServer({
    actions: registry,
    database,
    scope: createScopeResolver(() => database.db),
    auth: createAuth(database),
    plugins: [tallyoRoutes()],
  });
  await authCall("/sign-up/email", { name: "Mei", email: "mei@shop.test", password: "first-password" });
}, 60_000);

afterAll(() => {
  restorePlatform();
  return server?.close();
});

async function lastMailTo(email: string) {
  await Promise.all(sending.splice(0));
  return mails.filter((mail) => mail.to.includes(email)).at(-1);
}

async function authCall(path: string, body: unknown): Promise<Response> {
  return server.fetch(
    new Request(`${ORIGIN}/_parlor/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify(body),
    }),
  );
}

async function signIn(password: string, email = "mei@shop.test"): Promise<string | undefined> {
  const response = await authCall("/sign-in/email", { email, password });
  if (!response.ok) return undefined;
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0]!)
    .join("; ");
}

function as(cookie: string | undefined): ActionClient<ActionsOf<typeof registry>> {
  return createActionClient<ActionsOf<typeof registry>>({
    baseUrl: ORIGIN,
    headers: () => (cookie ? { cookie } : {}),
    fetch: (input, init) => Promise.resolve(server.fetch(new Request(input, init))),
  });
}

test("authOptions answers signed out, and offers Google only when both credentials are set", async () => {
  expect(await as(undefined).call("authOptions", {})).toEqual({ google: false });
  await expect(as(undefined).call("getProfile", {})).rejects.toMatchObject({ code: "unauthenticated" });
  expect(googleCredentials({ GOOGLE_CLIENT_ID: "id" })).toBeUndefined();
  expect(googleCredentials({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" })).toEqual({ clientId: "id", clientSecret: "secret" });
});

test("a wrong current password is refused in plain words and changes nothing", async () => {
  const here = as(await signIn("first-password"));
  await expect(here.call("changePassword", { currentPassword: "not-it", newPassword: "second-password", revokeOtherSessions: false })).rejects.toMatchObject({
    code: "invalid_input",
    message: "The current password is incorrect.",
  });
  await expect(here.call("changePassword", { currentPassword: "first-password", newPassword: "short", revokeOtherSessions: false })).rejects.toMatchObject({
    code: "invalid_input",
  });
  expect(await signIn("first-password")).toBeDefined();
});

test("changePassword with revokeOtherSessions keeps this session and signs out every other one", async () => {
  const hereCookie = await signIn("first-password");
  const elsewhere = as(await signIn("first-password"));
  const here = as(hereCookie);
  expect(await elsewhere.call("getProfile", {})).toMatchObject({ email: "mei@shop.test", name: "Mei" });

  expect(await here.call("changePassword", { currentPassword: "first-password", newPassword: "second-password", revokeOtherSessions: true })).toEqual({
    otherSessionsRevoked: true,
  });
  expect(await here.call("getProfile", {})).toMatchObject({ email: "mei@shop.test" });
  await expect(elsewhere.call("getProfile", {})).rejects.toMatchObject({ code: "unauthenticated" });
  expect(await signIn("first-password")).toBeUndefined();
  expect(await signIn("second-password")).toBeDefined();
});

test("an account that signs in only with Google sets a password, then signs in with it too", async () => {
  await authCall("/sign-up/email", { name: "Lin", email: "lin@shop.test", password: "harbor-sun-41" });
  const lin = as(await signIn("harbor-sun-41", "lin@shop.test"));
  const [row] = await database.db.select({ id: user.id }).from(user).where(eq(user.email, "lin@shop.test"));
  await database.db.delete(account).where(and(eq(account.userId, row!.id), eq(account.providerId, "credential")));
  expect(await lin.call("getProfile", {})).toMatchObject({ hasPassword: false });

  await expect(lin.call("setPassword", { newPassword: "password" })).rejects.toMatchObject({ code: "invalid_input" });
  expect(await lin.call("setPassword", { newPassword: "maple-tide-73" })).toEqual({ hasPassword: true });
  expect(await lin.call("getProfile", {})).toMatchObject({ hasPassword: true });
  expect(await signIn("maple-tide-73", "lin@shop.test")).toBeDefined();
});

test("an account that has a password changes it instead of setting one", async () => {
  const mei = as(await signIn("second-password"));
  expect(await mei.call("getProfile", {})).toMatchObject({ hasPassword: true });
  await expect(mei.call("setPassword", { newPassword: "third-password-9" })).rejects.toMatchObject({
    code: "invalid_input",
    message: "This account already has a password; change it with the current one.",
  });
});

test("a forgotten password is reset through the emailed link, which also proves the address", async () => {
  const before = mails.length;
  expect((await authCall("/request-password-reset", { email: "nobody@shop.test", redirectTo: `${ORIGIN}/reset-password` })).ok).toBe(true);
  await Promise.all(sending.splice(0));
  expect(mails.length).toBe(before);

  expect((await authCall("/request-password-reset", { email: "mei@shop.test", redirectTo: `${ORIGIN}/reset-password` })).ok).toBe(true);
  const mail = await lastMailTo("mei@shop.test");
  expect(mail?.subject).toBe("重設你的 Tallyo 密碼");
  const link = /https?:\/\/\S+/.exec(mail!.text)![0];
  const landing = await server.fetch(new Request(link));
  const token = new URL(landing.headers.get("location")!, ORIGIN).searchParams.get("token");
  expect(new URL(landing.headers.get("location")!, ORIGIN).pathname).toBe("/reset-password");

  expect((await authCall("/reset-password", { newPassword: "password", token })).ok).toBe(false);
  expect((await authCall("/reset-password", { newPassword: "fourth-pass-77", token })).ok).toBe(true);
  expect(await signIn("fourth-pass-77")).toBeDefined();
  const [row] = await database.db.select({ emailVerified: user.emailVerified }).from(user).where(eq(user.email, "mei@shop.test"));
  expect(row?.emailVerified).toBe(true);
  expect((await authCall("/reset-password", { newPassword: "fifth-pass-88", token })).ok).toBe(false);
});

test("a code sent to the address signs the account in, and never makes a new one", async () => {
  expect((await authCall("/email-otp/send-verification-otp", { email: "mei@shop.test", type: "sign-in" })).ok).toBe(true);
  const code = /\b(\d{6})\b/.exec((await lastMailTo("mei@shop.test"))!.text)![1];
  expect((await authCall("/sign-in/email-otp", { email: "mei@shop.test", otp: "000000" === code ? "111111" : "000000" })).ok).toBe(false);
  const signedIn = await authCall("/sign-in/email-otp", { email: "mei@shop.test", otp: code });
  expect(signedIn.ok).toBe(true);
  expect(signedIn.headers.getSetCookie().length).toBeGreaterThan(0);

  await authCall("/email-otp/send-verification-otp", { email: "nobody@shop.test", type: "sign-in" });
  expect((await authCall("/sign-in/email-otp", { email: "nobody@shop.test", otp: "123456" })).ok).toBe(false);
  expect(await database.db.select().from(user).where(eq(user.email, "nobody@shop.test"))).toEqual([]);
});

test("pendingGoogleLink names the account a stopped Google sign-in was for, and nothing for a bad token", async () => {
  const [mei] = await database.db.select({ id: user.id }).from(user).where(eq(user.email, "mei@shop.test"));
  const token = await pendingLinkToken({ userId: mei!.id, googleAccountId: "google-sub-mei", googleVerified: true }, SECRET);
  expect(await as(undefined).call("pendingGoogleLink", { token })).toEqual({ email: "mei@shop.test", name: "Mei", image: null, hasPassword: true, joinsDirectly: true });
  await expect(as(undefined).call("pendingGoogleLink", { token: "nope" })).rejects.toMatchObject({ code: "not_found" });
});

test("once the account proves itself, the Google identity it was found by joins it without a second Google sign-in", async () => {
  const [mei] = await database.db.select({ id: user.id }).from(user).where(eq(user.email, "mei@shop.test"));
  const [lin] = await database.db.select({ id: user.id }).from(user).where(eq(user.email, "lin@shop.test"));
  await database.db.update(user).set({ emailVerified: false }).where(eq(user.id, mei!.id));
  const token = await pendingLinkToken({ userId: mei!.id, googleAccountId: "google-sub-mei", googleVerified: true }, SECRET);

  await expect(as(await signIn("maple-tide-73", "lin@shop.test")).call("linkPendingGoogle", { token })).rejects.toMatchObject({ code: "forbidden" });
  const mine = as(await signIn("fourth-pass-77"));
  expect(await mine.call("linkPendingGoogle", { token })).toEqual({ linked: true });
  const google = await database.db.select({ userId: account.userId }).from(account).where(and(eq(account.providerId, "google"), eq(account.accountId, "google-sub-mei")));
  expect(google).toEqual([{ userId: mei!.id }]);
  expect((await database.db.select({ emailVerified: user.emailVerified }).from(user).where(eq(user.id, mei!.id)))[0]?.emailVerified).toBe(true);
  expect(await mine.call("linkPendingGoogle", { token })).toEqual({ linked: true });

  const stolen = await pendingLinkToken({ userId: lin!.id, googleAccountId: "google-sub-mei", googleVerified: true }, SECRET);
  await expect(as(await signIn("maple-tide-73", "lin@shop.test")).call("linkPendingGoogle", { token: stolen })).rejects.toMatchObject({ code: "invalid_input" });
});

test("the range site pages open on is kept on the account, named ranges only", async () => {
  await authCall("/sign-up/email", { name: "Kai", email: "kai@shop.test", password: "cedar-wind-58" });
  const kai = as(await signIn("cedar-wind-58", "kai@shop.test"));
  expect(await kai.call("getProfile", {})).toMatchObject({ range: null });

  expect(await kai.call("setDefaultRange", { range: "today" })).toEqual({ range: "today" });
  expect(await kai.call("getProfile", {})).toMatchObject({ range: "today" });
  expect(await as(await signIn("cedar-wind-58", "kai@shop.test")).call("getProfile", {})).toMatchObject({ range: "today" });

  await kai.call("updateProfile", { locale: "en" });
  expect(await kai.call("setDefaultRange", { range: "7d" })).toEqual({ range: "7d" });
  expect(await kai.call("getProfile", {})).toMatchObject({ range: "7d", locale: "en" });
  await expect(kai.call("setDefaultRange", { range: "2026-11-01..2026-11-30" as never })).rejects.toMatchObject({ code: "invalid_input" });
});
