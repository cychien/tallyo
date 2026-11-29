import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { LOCALES } from "../../../i18n/index.js";
import { articlePath, BLOG_FOLDERS, GROWTH_LOCALES, growthGuidePath, parseArticleId, readingMinutes, sectionPath } from "./blog";

const CONTENT = fileURLToPath(new URL("../content/blog/", import.meta.url));
const slugsIn = (folder: string) => readdirSync(`${CONTENT}${folder}`).filter((file) => file.endsWith(".mdx")).map((file) => file.slice(0, -".mdx".length)).sort();

describe("blog", () => {
  it("has every blog post in every language; Growth 101 guides may be in fewer", () => {
    const [first, ...rest] = LOCALES.map((locale) => slugsIn(BLOG_FOLDERS[locale]));
    expect(first!.length).toBeGreaterThan(0);
    for (const slugs of rest) expect(slugs).toEqual(first);
  });

  it("reads an entry's language and slug from its id", () => {
    expect(parseArticleId("zh-tw/google-analytics-alternatives")).toEqual({ locale: "zh-TW", slug: "google-analytics-alternatives" });
    expect(parseArticleId("en/google-analytics-alternatives")).toEqual({ locale: "en", slug: "google-analytics-alternatives" });
    expect(() => parseArticleId("fr/x")).toThrow();
    expect(() => parseArticleId("en/a/b")).toThrow();
  });

  it("puts Chinese articles under /zh-tw, at the trailing-slash address the host serves", () => {
    expect(articlePath("x", "zh-TW")).toBe("/zh-tw/blog/x/");
    expect(articlePath("x", "en")).toBe("/blog/x/");
    expect(articlePath("x", "zh-TW", "growth")).toBe("/zh-tw/growth/x/");
    expect(sectionPath("growth", "zh-CN")).toBe("/zh-cn/growth/");
  });

  it("knows which languages Growth 101 and each guide are written in", () => {
    const growth = fileURLToPath(new URL("../content/growth/", import.meta.url));
    const written = LOCALES.filter((locale) => {
      try {
        return readdirSync(`${growth}${BLOG_FOLDERS[locale]}`).some((file) => file.endsWith(".mdx"));
      } catch {
        return false;
      }
    });
    expect(GROWTH_LOCALES).toEqual(written);
    expect(growthGuidePath("utm", "zh-TW")).toBe("/zh-tw/growth/utm/");
    expect(growthGuidePath("no-such-guide", "zh-TW")).toBeUndefined();
  });

  it("estimates reading time from characters in Chinese and words in English", () => {
    expect(readingMinutes("字".repeat(2000), "zh-TW")).toBe(5);
    expect(readingMinutes("word ".repeat(1150), "en")).toBe(5);
    expect(readingMinutes("", "en")).toBe(1);
  });
});
