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
  });
});
