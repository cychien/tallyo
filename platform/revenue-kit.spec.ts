import { expect, test } from "vitest";

import { revenueKit } from "./index.js";

test("a preview connects no payment platform, even with the app secret it needs", () => {
  const secret = { BETTER_AUTH_SECRET: "a-test-secret-that-is-long-enough-for-better-auth" };
  expect(revenueKit("https://tallyo-pr-12.fly.dev", "https://collect.invalid", { ...secret, PREVIEW: "1" })).toBeUndefined();
  expect(revenueKit("https://app.gettallyo.com", "https://t.gettallyo.com", secret)?.origin).toBe("https://app.gettallyo.com");
});
