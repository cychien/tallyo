import { describe, expect, test } from "vitest";

import { heatLevels, pageName, renderWidget, type RenderOptions, WIDGET_CSS } from "./render.js";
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
    expect(withCity).toContain("台中的顧客買了 <b>冬季香氛禮盒</b><small>2 分鐘前</small>");
    expect(withCity).toContain('class="ticker still"');
    expect(withCity).toContain("有訪客完成了 <b>訂閱電子報</b><small>1 小時前</small>");
    expect(renderWidget(feed(false), options)).toContain("有顧客買了 <b>冬季香氛禮盒</b>");
    expect(renderWidget(feed(true), { ...options, locale: "en" })).toContain("Someone in Taichung bought <b>冬季香氛禮盒</b>");
  });

  test("a purchase shows a shopping bag, a product's momentum a flame instead of its count, and a goal a star", () => {
    const html = renderWidget(
      {
        kind: "feed",
        options: { types: ["purchase", "total", "goal"], city: true },
        data: { items: [{ type: "purchase", at: "2026-11-27T09:58:00Z", city: null, product: null }, { type: "total", count: 38, product: "冬季香氛禮盒" }, { type: "goal", at: "2026-11-27T09:00:00Z", city: null, goal: "訂閱電子報" }] },
        site,
        accent: "#2F6B55",
      },
      options,
    );
    const icons = [...html.matchAll(/<span class="ic">(.*?)<\/span>/g)].map(([, icon]) => (icon!.startsWith("<svg") ? `svg:${icon!.match(/<path/g)!.length}` : icon));
    expect(icons).toEqual(["svg:3", "svg:1", "★"]);
  });

  test("an embed draws bare, without the card around it; a preview keeps the card", () => {
    const payload: WidgetPayload = { kind: "pulse", options: { range: "30m", metric: "views" }, data: { total: 3, buckets: [1, 2] }, site, accent: "#2F6B55" };
    expect(renderWidget(payload, { ...options, bare: true })).toMatch(/^<div class="tly light bare"/);
    expect(renderWidget(payload, options)).toMatch(/^<div class="tly light"/);
    expect(WIDGET_CSS).toContain(".tly.bare .card{background:none;border-radius:0;box-shadow:none;padding:0}");
  });

  test("a widget carries the Tallyo mark unless its payload says the plan has none, and then leaves no empty footer", () => {
    const pulse = (mark?: boolean): WidgetPayload => ({ kind: "pulse", options: { range: "30m", metric: "views" }, data: { total: 184, buckets: [1, 2, 4] }, site, accent: "#2F6B55", ...(mark === undefined ? {} : { mark }) });
    const marked = '<div class="foot"><a class="by" href="https://gettallyo.com/"';
    expect(renderWidget(pulse(true), options)).toContain(marked);
    expect(renderWidget(pulse(), options)).toContain(marked);
    expect(renderWidget(pulse(false), options)).not.toMatch(/class="by"|class="foot/);
    const heatmap = (mark: boolean): WidgetPayload => ({ kind: "heatmap", options: { range: "26w", metric: "visits" }, data: { total: 9, end: "2026-11-27", days: [0, 4, 5], peakWeekStart: "2026-11-23" }, site, accent: "#2F6B55", mark });
    expect(renderWidget(heatmap(false), options)).toMatch(/<div class="foot spread"><span class="muted">[^<]+<\/span><\/div>/);
    expect(renderWidget(heatmap(true), options)).toMatch(/<div class="foot spread"><a class="by"/);
  });

  test("the accent, the page's theme and the reader's language reach the markup", () => {
    const pulse: WidgetPayload = { kind: "pulse", options: { range: "30m", metric: "views" }, data: { total: 184, buckets: [1, 2, 4] }, site, accent: "#8A5A3B" };
    const html = renderWidget(pulse, { ...options, theme: "dark" });
    expect(html).toMatch(/^<div class="tly dark" lang="zh-Hant" style="--accent:#8A5A3B">/);
    expect(html).toContain("<b>184</b><span>次瀏覽</span>");
    const simplified = renderWidget(pulse, { ...options, locale: "zh-CN" });
    expect(simplified).toMatch(/^<div class="tly light" lang="zh-Hans"/);
    expect(simplified).toContain("<span>次浏览</span>");
  });
});

describe("pageName", () => {
  const shop = { name: "小島香氛", domain: "www.island.tw" };
  test("a page is named by its title without the site's own name or an unread count, and by its path without a title", () => {
    expect(pageName("冬季香氛禮盒 | 小島香氛", "/box", shop)).toBe("冬季香氛禮盒");
    expect(pageName("冬季香氛禮盒｜小島香氛", "/box", shop)).toBe("冬季香氛禮盒");
    expect(pageName("Island - 冬季香氛禮盒", "/box", shop)).toBe("冬季香氛禮盒");
    expect(pageName("(3) T-shirt - 限量款 | island.tw", "/tee", shop)).toBe("T-shirt - 限量款");
    expect(pageName("小島香氛", "/", shop)).toBe("小島香氛");
    expect(pageName(null, "/products/box", shop)).toBe("/products/box");
  });

  test("the feed and the summary show a page's title, and its path when it sent none", () => {
    const feed = renderWidget(
      {
        kind: "feed",
        options: { types: ["pageview"], city: true },
        data: { items: [{ type: "pageview", at: "2026-11-27T09:58:00Z", city: "Taipei", path: "/box", title: "冬季香氛禮盒 | 小島香氛" }, { type: "pageview", at: "2026-11-27T09:57:00Z", city: null, path: "/about" }] },
        site: shop,
        accent: "#2F6B55",
      },
      options,
    );
    expect(feed).toContain("台北的訪客正在看 <b>冬季香氛禮盒</b>");
    expect(feed).toContain("有訪客正在看 /about");
    const summary = renderWidget({ kind: "summary", options: { range: "30d", metric: "visitors", highlights: ["page"] }, data: { total: 10, city: null, source: null, hour: null, page: "/box", pageTitle: "冬季香氛禮盒 | 小島香氛" }, site: shop, accent: "#2F6B55" }, options);
    expect(summary).toContain("<b>冬季香氛禮盒</b>");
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
