import { expect, test } from "vitest";

import { sealer, stateSigner } from "./secrets.js";

test("a sealed token opens only under the same secret and unaltered", async () => {
  const sealed = await sealer("secret-a").seal("1//refresh-token");
  expect(sealed).not.toContain("refresh");
  expect(await sealer("secret-a").open(sealed)).toBe("1//refresh-token");
  expect(await sealer("secret-b").open(sealed)).toBeNull();
  expect(await sealer("secret-a").open(`${sealed.slice(0, -2)}AA`)).toBeNull();
  expect(await sealer("secret-a").open("garbage")).toBeNull();
});

test("a signed state verifies until it expires, and not under another secret or once altered", async () => {
  const now = new Date("2026-11-20T00:00:00Z");
  const state = { siteId: "site_1", scope: "org:o1", userId: "u1", returnTo: "/sites/site_1/distribution", expires: now.getTime() + 60_000 };
  const token = await stateSigner("secret-a").sign(state);
  expect(await stateSigner("secret-a").verify(token, now)).toEqual(state);
  expect(await stateSigner("secret-a").verify(token, new Date(now.getTime() + 61_000))).toBeNull();
  expect(await stateSigner("secret-b").verify(token, now)).toBeNull();
  const [body, signature] = token.split(".");
  const forged = btoa(JSON.stringify({ ...state, userId: "u2" })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  expect(await stateSigner("secret-a").verify(`${forged}.${signature}`, now)).toBeNull();
  expect(body).toBeTruthy();
});
