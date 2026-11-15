import { describe, expect, test } from "vitest";

import { pageviewCounts, pathPatternMatches } from "./paths.js";

describe("page rules", () => {
  test("* matches any run of characters, including none and slashes; nothing else is special", () => {
    expect(pathPatternMatches("/account/*", "/account/orders/12")).toBe(true);
    expect(pathPatternMatches("/account/*", "/account/")).toBe(true);
    expect(pathPatternMatches("/account/*", "/account")).toBe(false);
    expect(pathPatternMatches("/account*", "/account")).toBe(true);
    expect(pathPatternMatches("/blog/*/comments", "/blog/2026/hello/comments")).toBe(true);
    expect(pathPatternMatches("/blog/*/comments", "/blog/comments")).toBe(false);
    expect(pathPatternMatches("/a*b*a", "/aba")).toBe(true);
    expect(pathPatternMatches("/a*a", "/a")).toBe(false);
    expect(pathPatternMatches("/pricing", "/pricing")).toBe(true);
    expect(pathPatternMatches("/pricing", "/pricing/")).toBe(false);
    expect(pathPatternMatches("/p.ice", "/price")).toBe(false);
    expect(pathPatternMatches("*", "/anything")).toBe(true);
  });

  test("an excluded path never counts; a tracked list, when present, is the only thing that counts", () => {
    expect(pageviewCounts({}, "/account/orders")).toBe(true);
    expect(pageviewCounts({ excludedPaths: ["/account/*"] }, "/account/orders")).toBe(false);
    expect(pageviewCounts({ excludedPaths: ["/account/*"] }, "/pricing")).toBe(true);
    expect(pageviewCounts({ trackedPaths: ["/", "/blog/*"] }, "/blog/hello")).toBe(true);
    expect(pageviewCounts({ trackedPaths: ["/", "/blog/*"] }, "/dashboard")).toBe(false);
    expect(pageviewCounts({ trackedPaths: ["/blog/*"], excludedPaths: ["/blog/drafts/*"] }, "/blog/drafts/x")).toBe(false);
    expect(pageviewCounts({ trackedPaths: [], excludedPaths: [] }, "/anything")).toBe(true);
  });
});
