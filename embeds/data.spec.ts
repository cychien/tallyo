import { describe, expect, test } from "vitest";

import { fastestGrowing, localDate, peakWeek, summaryRanges } from "./data.js";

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
