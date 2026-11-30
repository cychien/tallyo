import { describe, expect, test } from "vitest";

import { fastestGrowing, localDate, peakWeek, summaryRanges, widgetData } from "./data.js";

describe("widget data helpers", () => {
  test("the fastest-growing source gained the most visitors, named by its domain", () => {
    const current = [
      { value: "google.com · Organic Search", count: 120 },
      { value: "threads.net · Organic Social", count: 90 },
      { value: "Direct", count: 300 },
    ];
    const previous = [
      { value: "google.com · Organic Search", count: 110 },
      { value: "threads.net · Organic Social", count: 20 },
      { value: "Direct", count: 290 },
    ];
    expect(fastestGrowing(current, previous)).toBe("threads.net");
    expect(fastestGrowing([{ value: "Direct", count: 5 }], [{ value: "Direct", count: 9 }])).toBeNull();
  });

  test("the busiest week starts on a Monday and is null when nothing happened", () => {
    // 2026-11-02 is a Monday: two weeks, the second one busier.
    expect(peakWeek([1, 1, 1, 1, 1, 1, 1, 5, 5, 0, 0, 0, 0, 0], "2026-11-02")).toBe("2026-11-09");
    expect(peakWeek([0, 0, 0], "2026-11-02")).toBeNull();
  });

  test("ranges are cut on the site's local dates, with the previous period of the same length", () => {
    const now = new Date("2026-11-27T17:00:00Z");
    expect(localDate(now, "Asia/Taipei")).toBe("2026-11-28");
    expect(summaryRanges("7d", "Asia/Taipei", now)).toMatchObject({ current: { from: "2026-11-22", to: "2026-11-28" }, previous: { from: "2026-11-15", to: "2026-11-21" } });
    expect(summaryRanges("year", "Asia/Taipei", now)).toMatchObject({ current: { from: "2026-01-01", to: "2026-11-28" }, previous: { from: "2025-01-01", to: "2025-11-28" } });
  });
});

describe("page titles in widget data", () => {
  test("a feed shows each page's title, and its path when the title lookup fails instead of failing", async () => {
    const pageview = (path: string) => ({ at: "2026-11-27 09:58:00.000", order_id: "", event: "$pageview", city: "Taipei", path, product: "", goal: "" });
    const context = (titles: "ok" | "fails") => ({
      deps: {
        now: () => new Date("2026-11-27T10:00:00Z"),
        goals: async () => [],
        clickhouse: {
          run: async (query: { readonly text: string }) => {
            if (!query.text.includes("site_page_titles")) return [pageview("/box"), pageview("/about"), pageview("/box")];
            if (titles === "fails") throw new Error("Unknown table page_titles");
            return [{ path: "/box", title: "冬季香氛禮盒" }];
          },
        },
      },
      site: { chId: 7, timezone: "Asia/Taipei", excludedPersons: [] },
      goals: async () => [],
      path: null,
    }) as never;
    const spec = { kind: "feed", options: { types: ["pageview"], city: false } } as const;
    const titled = (await widgetData(spec, context("ok"))) as unknown as { items: { title?: string | null }[] };
    expect(titled.items.map((item) => item.title)).toEqual(["冬季香氛禮盒", null, "冬季香氛禮盒"]);
    const fallback = (await widgetData(spec, context("fails"))) as unknown as { items: { path: string; title?: string | null }[] };
    expect(fallback.items.map((item) => [item.path, item.title])).toEqual([["/box", null], ["/about", null], ["/box", null]]);
  });
});
