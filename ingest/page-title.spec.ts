import { describe, expect, test } from "vitest";

import { pageTitleOf } from "./page-title.js";
import { PAGE_TITLE_MAX } from "./vocabulary.js";

describe("pageTitleOf", () => {
  test("collapses whitespace, trims, cuts long titles and drops blank ones", () => {
    expect(pageTitleOf("  冬季香氛禮盒\n | 小島香氛 ")).toBe("冬季香氛禮盒 | 小島香氛");
    expect(pageTitleOf("a".repeat(500))).toHaveLength(PAGE_TITLE_MAX);
    expect(pageTitleOf("   ")).toBeUndefined();
    expect(pageTitleOf(undefined)).toBeUndefined();
  });
});
