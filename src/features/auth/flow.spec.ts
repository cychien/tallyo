import { expect, test } from "vitest";

import { signUpNext } from "./flow.js";

test("a site sent from the website leads sign-up to adding that site", () => {
  expect(signUpNext({ site: "https://shop.example.com/" })).toBe("/onboarding/site?domain=https%3A%2F%2Fshop.example.com%2F");
});

test("an explicit next wins, and no site keeps the default", () => {
  expect(signUpNext({ site: "shop.example.com", next: "/invite/abc" })).toBe("/invite/abc");
  expect(signUpNext({})).toBeUndefined();
  expect(signUpNext({ site: "   " })).toBeUndefined();
});
