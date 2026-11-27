import { describe, expect, test } from "vitest";

import { heatLevels, renderWidget, type RenderOptions } from "./render.js";
import type { WidgetPayload } from "./types.js";

const options: RenderOptions = { locale: "zh-TW", theme: "light", markUrl: "https://t.test/mark.png", homeUrl: "https://gettallyo.com/", now: new Date("2026-11-27T10:00:00Z") };
const site = { name: "森森選物", domain: "senlife.tw" };

describe("renderWidget", () => {
  test("an online widget uses the owner's sentence, escaped, and disappears while nobody is there", () => {
    const payload = (visitors: number, text: string): WidgetPayload => ({ kind: "online", options: { scope: "site", text, hideWhenEmpty: true }, data: { visitors }, site, accent: "#2F6B55" });
    expect(renderWidget(payload(23, "<b>{n}</b> 人在逛"), options)).toContain("&lt;b&gt;<b>23</b>&lt;/b&gt; 人在逛");
    expect(renderWidget(payload(23, ""), options)).toContain("<b>23</b> 人正在看這個網站");
    expect(renderWidget(payload(0, ""), options)).toBe("");
  });

  test("a feed names the city when the owner shows it, and the customer otherwise", () => {
    const feed = (city: boolean): WidgetPayload => ({
      kind: "feed",
      options: { types: ["purchase", "goal"], city },
      data: { items: [{ type: "purchase", at: "2026-11-27T09:58:00Z", city: "Taichung", product: "冬季香氛禮盒" }, { type: "goal", at: "2026-11-27T09:00:00Z", city: null, goal: "訂閱電子報" }] },
      site,
      accent: "#2F6B55",
    });
    const withCity = renderWidget(feed(true), options);
    expect(withCity).toContain("台中的顧客買了《冬季香氛禮盒》<small>2 分鐘前</small>");
    expect(withCity).toContain('class="ticker still"');
    expect(withCity).toContain("有訪客完成了「訂閱電子報」<small>1 小時前</small>");
    expect(renderWidget(feed(false), options)).toContain("有顧客買了《冬季香氛禮盒》");
    expect(renderWidget(feed(true), { ...options, locale: "en" })).toContain("Someone in Taichung bought 冬季香氛禮盒");
  });

  test("the accent and the page's theme reach the markup", () => {
    const html = renderWidget({ kind: "pulse", options: { range: "30m", metric: "views" }, data: { total: 184, buckets: [1, 2, 4] }, site, accent: "#8A5A3B" }, { ...options, theme: "dark" });
    expect(html).toMatch(/^<div class="tly dark" style="--accent:#8A5A3B">/);
    expect(html).toContain("<b>184</b><span>次瀏覽</span>");
  });
});

describe("heatLevels", () => {
  test("cells are graded by the quartiles of active days, so one spike does not wash out the rest", () => {
    const level = heatLevels([0, 1, 2, 3, 4, 5, 6, 7, 8, 200]);
    expect([0, 1, 3, 5, 7, 200].map(level)).toEqual([0, 1, 1, 2, 3, 4]);
  });
});

describe("feed ticker", () => {
  test("more items than three move up one row at a time and loop", () => {
    const items = Array.from({ length: 5 }, (_, index) => ({ type: "goal" as const, at: "2026-11-27T09:00:00Z", city: null, goal: `目標${index}` }));
    const html = renderWidget({ kind: "feed", options: { types: ["goal"], city: false }, data: { items }, site, accent: "#2F6B55" }, options);
    expect(html).toContain("@keyframes tly-feed-5{0.00%,16.40%{transform:translateY(-0px)}20.00%,36.40%{transform:translateY(-48px)}");
    expect(html).toContain("100%{transform:translateY(-240px)}");
    expect(html).toContain("animation:tly-feed-5 15s");
    expect(html.match(/class="row"/g)).toHaveLength(8);
  });
});
