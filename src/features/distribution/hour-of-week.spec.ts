import { describe, expect, it } from "vitest";

import { hourOfWeek, localHourNow, shiftDate, utcOffsetLabel } from "./hour-of-week.js";

describe("hourOfWeek", () => {
  it("averages each local weekday and hour over its occurrences and skips hours not over yet", () => {
    const series = [
      { start: "2026-11-02T09:00", values: { visitors: 4 } },
      { start: "2026-11-09T09:00", values: { visitors: 8 } },
      { start: "2026-11-08T21:00", values: { visitors: 3 } },
      { start: "2026-11-09T10:00", values: { visitors: 50 } },
    ];
    const grid = hourOfWeek(series, "visitors", "2026-11-09T09:00");
    expect(grid.means[0]![9]).toBe(6);
    expect(grid.counts[0]![9]).toBe(2);
    expect(grid.means[6]![21]).toBe(3);
    expect(grid.means[0]![10]).toBe(0);
    expect(grid.counts[0]![10]).toBe(0);
    expect(grid.peak).toEqual({ weekday: 0, hour: 9, value: 6 });
  });

  it("leaves out the days before the site's first day with data", () => {
    const series = [
      { start: "2026-11-01T02:00", values: { visitors: 0 } },
      { start: "2026-11-08T02:00", values: { visitors: 0 } },
      { start: "2026-11-15T02:00", values: { visitors: 17 } },
    ];
    const grid = hourOfWeek(series, "visitors", "2026-11-15T12:00", "2026-11-14");
    expect(grid.means[6]![2]).toBe(17);
    expect(grid.counts[6]![2]).toBe(1);
  });

  it("has no peak when nothing happened", () => {
    expect(hourOfWeek([{ start: "2026-11-02T09:00", values: { visitors: 0 } }], "visitors", "2026-11-03T00:00").peak).toBeNull();
  });
});

describe("site clock helpers", () => {
  it("names the local hour and offset of a timezone", () => {
    const at = new Date("2026-11-08T09:30:00Z");
    expect(localHourNow("Asia/Taipei", at)).toBe("2026-11-08T17:00");
    expect(utcOffsetLabel("Asia/Taipei", at)).toBe("UTC+8");
    expect(utcOffsetLabel("UTC", at)).toBe("UTC");
  });

  it("shifts dates across month ends", () => {
    expect(shiftDate("2026-11-08", -30)).toBe("2026-10-09");
  });
});
