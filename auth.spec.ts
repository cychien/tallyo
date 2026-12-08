import { fileURLToPath } from "node:url";

import { createDatabase, type DatabaseHandle } from "@parlor/data";
import { afterAll, beforeAll, expect, test } from "vitest";

import { authApi, authSecret, createAuth, reviewerSessionCookies } from "./auth.js";

const SECRET = "a-test-secret-that-is-long-enough-for-better-auth";
let database: DatabaseHandle;

beforeAll(async () => {
  process.env.PARLOR_ORIGIN = "http://localhost:5199";
  process.env.BETTER_AUTH_SECRET = SECRET;
  database = await createDatabase({ dataDir: "memory://" });
  createAuth(database);
}, 60_000);

afterAll(() => database?.close());

test("a start that failed is tried again, and requests that arrive together share one start", async () => {
  await expect(authSecret()).rejects.toThrow();
  await database.migrate(fileURLToPath(new URL("./migrations", import.meta.url)));
  await expect(Promise.all([authSecret(), authSecret(), authSecret()])).resolves.toEqual([SECRET, SECRET, SECRET]);
});

test("the preview's reviewer signs in with the seeded password even after someone changed it", async () => {
  const email = "reviewer@example.com";
  await authApi().signUpEmail({ body: { name: "Preview Reviewer", email, password: "ledger-harbor-4417" } });
  const { headers } = await authApi().signInEmail({ body: { email, password: "ledger-harbor-4417" }, returnHeaders: true });
  const cookie = headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
  await authApi().changePassword({ body: { currentPassword: "ledger-harbor-4417", newPassword: "someone-else-9921" }, headers: new Headers({ cookie }) });
  const cookies = await reviewerSessionCookies(email, "ledger-harbor-4417");
  expect(cookies.some((line) => line.includes("session_token="))).toBe(true);
});
