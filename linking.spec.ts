import { describe, expect, test } from "vitest";

import { type LinkFacts, linksByItself, pendingLinkToken, readPendingLink } from "./linking.js";

const now = new Date("2026-11-10T00:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
const facts = (overrides: Partial<LinkFacts> = {}): LinkFacts => ({
  email: "mei@gmail.com",
  googleVerified: true,
  hostedDomain: null,
  localVerified: true,
  passwordChangedAt: daysAgo(30),
  now,
  ...overrides,
});

describe("linksByItself", () => {
  test("a verified Gmail address joins a verified account whose password has been quiet for a week", () => {
    expect(linksByItself(facts())).toBe(true);
    expect(linksByItself(facts({ passwordChangedAt: null }))).toBe(true);
  });

  test("a company address joins only through its own Google Workspace", () => {
    expect(linksByItself(facts({ email: "mei@shop.tw", hostedDomain: "shop.tw" }))).toBe(true);
    expect(linksByItself(facts({ email: "mei@shop.tw", hostedDomain: null }))).toBe(false);
    expect(linksByItself(facts({ email: "mei@shop.tw", hostedDomain: "other.tw" }))).toBe(false);
  });

  test("any doubt sends the person to prove the account first", () => {
    expect(linksByItself(facts({ googleVerified: false }))).toBe(false);
    expect(linksByItself(facts({ localVerified: false }))).toBe(false);
    expect(linksByItself(facts({ passwordChangedAt: daysAgo(6) }))).toBe(false);
  });
});

describe("pending link token", () => {
  test("carries the account and the Google identity, readable only with the secret that made it", async () => {
    const link = { userId: "user_1", googleAccountId: "google-sub-1", googleVerified: true };
    const token = await pendingLinkToken(link, "a-secret-that-is-long-enough-for-tests");
    expect(await readPendingLink(token, "a-secret-that-is-long-enough-for-tests")).toEqual(link);
    expect(await readPendingLink(token, "another-secret-that-is-long-enough")).toBeNull();
    expect(await readPendingLink("not-a-token", "a-secret-that-is-long-enough-for-tests")).toBeNull();
  });
});
