import { expect, test } from "vitest";

import { sameOriginPath } from "./next.js";

test.each([
  [null, "/"],
  ["", "/"],
  ["/", "/"],
  ["/sites/site_preview", "/sites/site_preview"],
  ["/sites/site_preview/reports?range=30d#top", "/sites/site_preview/reports?range=30d#top"],
  ["/settings/archived", "/settings/archived"],
  ["/sites/caf%C3%A9", "/sites/caf%C3%A9"],
  ["/settings?return=https://example.test/", "/settings?return=https://example.test/"],
  ["/settings?q=hello world", "/settings?q=hello%20world"],
  ["/sites/a b", "/sites/a%20b"],
])("%j is a path on this origin: %j", (next, expected) => {
  expect(sameOriginPath(next)).toBe(expected);
});

test.each([
  "https://evil.example/",
  "//evil.example/",
  "/\\evil.example",
  "\\\\evil.example",
  "javascript:alert(1)",
  "sites",
  "/sites//x",
  "/%2F%2Fevil.example",
  "/%5Cevil.example",
  "/sites/%2e%2e/x",
  "/sites/../x",
  "/sites/./x",
  "/sites\u0000",
  "/sites\n",
  "/sites/%zz",
  `/${"a".repeat(2048)}`,
])("%j is refused", (next) => {
  expect(sameOriginPath(next)).toBeUndefined();
});
