import { describe, expect, test } from "vitest";

import { bucketsOf, subDayBucket } from "./intervals.js";
import { reportDefinitionSchema } from "./model.js";

const trend = (range: unknown, interval: string) =>
  reportDefinitionSchema.safeParse({ range, report: { kind: "trend", interval, metrics: ["visitors"] } });

const issueOf = (result: ReturnType<typeof trend>) => (result.success ? undefined : result.error.issues[0]?.message);

describe("sub-day buckets", () => {
  test("are named by the site's local clock", () => {
    expect(subDayBucket(new Date("2026-11-05T05:07:42Z"), "Asia/Taipei", "hour")).toBe("2026-11-05T13:00");
    expect(subDayBucket(new Date("2026-11-05T05:07:42Z"), "Asia/Taipei", "minute")).toBe("2026-11-05T13:07");
    expect(subDayBucket(new Date("2026-11-05T05:07:42Z"), "Asia/Kolkata", "hour")).toBe("2026-11-05T10:00");
  });

  test("cover each local day whole, once per local hour, across DST", () => {
    const hours = (date: string, timezone: string) => bucketsOf(date, date, "hour", timezone);
    expect(hours("2026-11-05", "Asia/Taipei")).toHaveLength(24);
    expect(hours("2026-11-05", "Asia/Taipei")[0]).toBe("2026-11-05T00:00");
    expect(hours("2026-11-05", "Asia/Taipei").at(-1)).toBe("2026-11-05T23:00");
    expect(hours("2026-03-08", "America/New_York")).toHaveLength(23);
    expect(hours("2026-03-08", "America/New_York")).not.toContain("2026-03-08T02:00");
    expect(hours("2026-11-01", "America/New_York")).toHaveLength(24);
  });

  test("cover a day minute by minute, and the repeated fall-back hour once", () => {
    expect(bucketsOf("2026-11-05", "2026-11-05", "minute", "Asia/Taipei")).toHaveLength(1440);
    const fallBack = bucketsOf("2026-11-01", "2026-11-01", "minute", "America/New_York");
    expect(fallBack).toHaveLength(1440);
    expect(new Set(fallBack).size).toBe(1440);
  });

  test("leave day, week and month buckets as they were", () => {
    expect(bucketsOf("2026-11-02", "2026-11-12", "week", "Asia/Taipei")).toEqual(["2026-11-02", "2026-11-09"]);
    expect(bucketsOf("2026-10-30", "2026-11-02", "month", "Asia/Taipei")).toEqual(["2026-10-01", "2026-11-01"]);
  });
});

describe("a trend's interval", () => {
  test("is hourly over a range of up to 31 days", () => {
    for (const range of [{ preset: "today" }, { last: "7d" }, { last: "30d" }, { preset: "this_month" }, { preset: "last_month" }, { from: "2026-10-01", to: "2026-10-31" }]) {
      expect(trend(range, "hour").success, JSON.stringify(range)).toBe(true);
    }
    for (const range of [{ last: "90d" }, { last: "12mo" }, { preset: "this_year" }, { preset: "all_time" }, { from: "2026-10-01", to: "2026-11-01" }]) {
      expect(issueOf(trend(range, "hour")), JSON.stringify(range)).toMatch(/^interval hour covers a range of at most 31 days/);
    }
  });

  test("is by the minute over one day only", () => {
    for (const range of [{ preset: "today" }, { preset: "yesterday" }, { from: "2026-11-01", to: "2026-11-01" }]) {
      expect(trend(range, "minute").success, JSON.stringify(range)).toBe(true);
    }
    for (const range of [{ last: "7d" }, { preset: "this_month" }, { from: "2026-11-01", to: "2026-11-02" }]) {
      expect(issueOf(trend(range, "minute")), JSON.stringify(range)).toMatch(/^interval minute covers one day/);
    }
  });
});
