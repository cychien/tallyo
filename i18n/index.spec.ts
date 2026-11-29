import { describe, expect, it } from "vitest";

import { acceptedLanguages, cookieLocale, defineMessages, negotiateLocale, requestLocale } from "./index.js";

describe("negotiating a language", () => {
  it("takes the first language Tallyo speaks", () => {
    expect(negotiateLocale(["en-GB", "zh-TW"])).toBe("en");
    expect(negotiateLocale(["zh-CN", "en"])).toBe("zh-CN");
    expect(negotiateLocale(["ja", "en-US"])).toBe("en");
  });

  it("reads Taiwan, Hong Kong, Macao and Hant as Traditional Chinese and every other Chinese as Simplified", () => {
    for (const tag of ["zh-TW", "zh-HK", "zh-MO", "zh-Hant", "zh-Hant-CN", "zh_TW"]) expect(negotiateLocale([tag])).toBe("zh-TW");
    for (const tag of ["zh-CN", "zh-SG", "zh-MY", "zh-Hans", "zh-Hans-HK", "zh"]) expect(negotiateLocale([tag])).toBe("zh-CN");
  });

  it("gives English to a browser that asks for neither, and the default to one that asks for nothing", () => {
    expect(negotiateLocale(["ja", "ko"])).toBe("en");
    expect(negotiateLocale([])).toBe("zh-TW");
    expect(negotiateLocale(["*"])).toBe("zh-TW");
    expect(negotiateLocale([], "en")).toBe("en");
  });

  it("reads Accept-Language by quality, dropping refused tags", () => {
    expect(acceptedLanguages("en;q=0.5, zh-TW;q=0.9, fr;q=0, ja")).toEqual(["ja", "zh-TW", "en"]);
    expect(acceptedLanguages(null)).toEqual([]);
  });

  it("prefers the person's choice over what the browser asks for", () => {
    const headers = { "accept-language": "en-US,en;q=0.9" };
    expect(requestLocale(new Request("https://gettallyo.com/", { headers }))).toBe("en");
    expect(requestLocale(new Request("https://gettallyo.com/", { headers: { ...headers, cookie: "a=1; tallyo_locale=zh-TW" } }))).toBe("zh-TW");
    expect(requestLocale(new Request("https://gettallyo.com/"))).toBe("zh-TW");
    expect(requestLocale(new Request("https://gettallyo.com/"), "en")).toBe("en");
    expect(requestLocale(new Request("https://gettallyo.com/", { headers: { cookie: "tallyo_locale=zh-CN" } }))).toBe("zh-CN");
    expect(cookieLocale("tallyo_locale=fr")).toBeUndefined();
  });
});

describe("messages", () => {
  const m = defineMessages({
    "zh-TW": { visitors: "{n} 位訪客", greeting: "嗨，{name}！" },
    "zh-CN": { visitors: "{n} 位访客", greeting: "嗨，{name}！" },
    en: { visitors: { one: "{n} visitor", other: "{n} visitors" }, greeting: "Hi, {name}!" },
  });

  it("fills placeholders and picks a count's form", () => {
    expect(m.in("en")("visitors", { n: 1 })).toBe("1 visitor");
    expect(m.in("en")("visitors", { n: 3 })).toBe("3 visitors");
    expect(m.in("zh-TW")("visitors", { n: 1 })).toBe("1 位訪客");
    expect(m.in("zh-CN")("visitors", { n: 1 })).toBe("1 位访客");
  });

  it("splits a message around placeholders for rich text", () => {
    expect(m.in("en").parts("greeting", { name: { bold: "Ana" } })).toEqual(["Hi, ", { bold: "Ana" }, "!"]);
  });
});
