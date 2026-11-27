import { describe, expect, test } from "vitest";

import { shareCardSvg } from "./share-card.js";

describe("shareCardSvg", () => {
  test("a 1080 px square naming the site, its domain and its numbers, in the site's color", () => {
    const svg = shareCardSvg(
      { kind: "summary", options: { range: "30d", metric: "visitors", highlights: ["city", "source"] }, data: { total: 9842, city: "Taichung", source: "threads.net", hour: null, page: null }, site: { name: "森森<選物>", domain: "senlife.tw" }, accent: "#8A5A3B" },
      { locale: "zh-TW", now: new Date("2026-11-27T10:00:00Z") },
    );
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="1080" height="1080"/);
    expect(svg).toContain("森森&lt;選物&gt;");
    expect(svg).toContain(">senlife.tw<");
    expect(svg).toContain('fill="#8A5A3B" font-size="190" font-weight="600" letter-spacing="-5.7">9,842<');
    expect(svg).toContain(">台中<");
    expect(svg).toContain(">threads.net<");
    expect(svg).toContain('font-size="44" font-weight="500">森森&lt;選物&gt;<');
  });

  test("the site's avatar stands in for its initial when it has one", () => {
    const payload = { kind: "online", options: { scope: "site", text: "", hideWhenEmpty: true }, data: { visitors: 3 }, site: { name: "森森", domain: "senlife.tw" }, accent: "#8A5A3B" } as const;
    const now = new Date("2026-11-27T10:00:00Z");
    expect(shareCardSvg(payload, { locale: "zh-TW", now })).toContain(">森<");
    const withAvatar = shareCardSvg(payload, { locale: "zh-TW", now, siteImageDataUrl: "data:image/webp;base64,AAAA" });
    expect(withAvatar).toContain('<image href="data:image/webp;base64,AAAA"');
    expect(withAvatar).not.toContain(">森<");
  });

  test("a feed's names are bold, with no quotes around them", () => {
    const svg = shareCardSvg(
      { kind: "feed", options: { types: ["goal"], city: true }, data: { items: [{ type: "goal", at: "2026-11-27T09:58:00Z", city: "Taipei", goal: "訂閱電子報" }] }, site: { name: "森森", domain: "senlife.tw" }, accent: "#8A5A3B" },
      { locale: "zh-TW", now: new Date("2026-11-27T10:00:00Z") },
    );
    expect(svg).toContain('font-weight="500">台北的訪客完成了 <tspan font-weight="700">訂閱電子報</tspan></text>');
    expect(svg).not.toContain("「");
  });
});
