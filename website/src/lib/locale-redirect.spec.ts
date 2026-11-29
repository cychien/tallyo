import { describe, expect, it } from "vitest";

import { localePath, switchedPath, translatedPath } from "./i18n";
import { homeRedirect, legacyEnglishRedirect } from "./locale-redirect";

const home = (headers: Record<string, string> = {}) => homeRedirect(new Request("https://gettallyo.com/?ref=x", { headers }));

describe("the home page's language", () => {
  it("is English for crawlers and English or other readers", () => {
    expect(home()).toBeNull();
    expect(home({ "accept-language": "en-US,en;q=0.9" })).toBeNull();
    expect(home({ "accept-language": "ja" })).toBeNull();
  });

  it("sends Chinese readers, and those who chose Chinese, to /zh-tw/ with the query", () => {
    expect(home({ "accept-language": "zh-TW,zh;q=0.9" })?.headers.get("location")).toBe("/zh-tw/?ref=x");
    expect(home({ "accept-language": "en", cookie: "tallyo_locale=zh-TW" })?.headers.get("location")).toBe("/zh-tw/?ref=x");
  });

  it("sends Simplified Chinese readers, and those who chose it, to /zh-cn/", () => {
    expect(home({ "accept-language": "zh-CN,zh;q=0.9" })?.headers.get("location")).toBe("/zh-cn/?ref=x");
    expect(home({ "accept-language": "zh-HK" })?.headers.get("location")).toBe("/zh-tw/?ref=x");
    expect(home({ "accept-language": "zh-TW", cookie: "tallyo_locale=zh-CN" })?.headers.get("location")).toBe("/zh-cn/?ref=x");
  });

  it("keeps a Chinese browser on English once English was chosen", () => {
    expect(home({ "accept-language": "zh-TW", cookie: "tallyo_locale=en" })).toBeNull();
  });
});

describe("old /en addresses", () => {
  const to = (path: string) => legacyEnglishRedirect(new URL(path, "https://gettallyo.com"));

  it("move permanently to the same page at the root", () => {
    expect(to("/en/")?.status).toBe(301);
    expect(to("/en/")?.headers.get("location")).toBe("/");
    expect(to("/en")?.headers.get("location")).toBe("/");
    expect(to("/en/features/trends?x=1")?.headers.get("location")).toBe("/features/trends?x=1");
  });

  it("leave other paths alone", () => {
    expect(to("/english")).toBeNull();
    expect(to("/zh-tw/")).toBeNull();
  });
});

describe("paths per language", () => {
  it("puts English at the root and Chinese under /zh-tw and /zh-cn", () => {
    expect(localePath("/#pricing", "en")).toBe("/#pricing");
    expect(localePath("/#pricing", "zh-TW")).toBe("/zh-tw/#pricing");
    expect(translatedPath("/zh-tw/features/trends", "en")).toBe("/features/trends");
    expect(translatedPath("/features/trends", "zh-TW")).toBe("/zh-tw/features/trends");
    expect(translatedPath("/zh-tw", "en")).toBe("/");
    expect(localePath("/pricing/", "zh-CN")).toBe("/zh-cn/pricing/");
    expect(translatedPath("/zh-tw/blog/x/", "zh-CN")).toBe("/zh-cn/blog/x/");
    expect(translatedPath("/zh-cn/features/", "zh-TW")).toBe("/zh-tw/features/");
    expect(translatedPath("/zh-cn", "en")).toBe("/");
    expect(translatedPath("/zh-cnx", "en")).toBe("/zh-cnx");
  });

  it("switches language to the same page when it is written in that language, else to that language's home", () => {
    expect(switchedPath("/zh-tw/pricing/", "en")).toBe("/pricing/");
    const zhTwOnly = { "zh-TW": "/zh-tw/growth/utm/" };
    expect(switchedPath("/zh-tw/growth/utm/", "zh-TW", zhTwOnly)).toBe("/zh-tw/growth/utm/");
    expect(switchedPath("/zh-tw/growth/utm/", "en", zhTwOnly)).toBe("/");
    expect(switchedPath("/zh-tw/growth/utm/", "zh-CN", zhTwOnly)).toBe("/zh-cn/");
  });
});
