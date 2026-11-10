import { fileURLToPath } from "node:url";

import { type ActionClient, createActionClient } from "@parlor/client";
import type { ActionsOf } from "@parlor/core/registry";
import { createDatabase, type DatabaseHandle } from "@parlor/data";
import { createServer, type FrameworkServer } from "@parlor/server";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";

import { createAuth, googleCredentials } from "../auth.js";
import { tallyoRoutes } from "../platform/routes.js";
import { account, user } from "../schema/index.js";
import { createScopeResolver } from "../tenancy/index.js";
import { registry } from "./index.js";

/**
 * The account actions that go through Better Auth itself, so they run against the real Better
 * Auth on the app's tables: sessions are cookies from its own sign-up and sign-in endpoints.
 */
const ORIGIN = "http://localhost:5199";
let server: FrameworkServer;
let database: DatabaseHandle;

beforeAll(async () => {
  process.env.PARLOR_ORIGIN = ORIGIN;
  process.env.BETTER_AUTH_SECRET = "a-test-secret-that-is-long-enough-for-better-auth";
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

afterAll(() => server?.close());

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
