import { describe, expect, test } from "vitest";

import { calendarIntervals, localDate, localMidnight } from "./calendar.js";

const iso = (intervals: ReturnType<typeof calendarIntervals>) =>
  intervals.map((interval) => [interval.validFrom.toISOString(), interval.validTo.toISOString(), interval.offsetSeconds]);

describe("calendarIntervals splits a timezone's offsets at every transition, to the second", () => {
  test("New York in 2026: spring forward and fall back", () => {
    expect(iso(calendarIntervals("America/New_York", new Date("2026-01-01T00:00:00Z"), new Date("2027-01-01T00:00:00Z")))).toEqual([
      ["2026-01-01T00:00:00.000Z", "2026-03-08T07:00:00.000Z", -18000],
      ["2026-03-08T07:00:00.000Z", "2026-11-01T06:00:00.000Z", -14400],
      ["2026-11-01T06:00:00.000Z", "2027-01-01T00:00:00.000Z", -18000],
    ]);
  });

  test("Lord Howe moves by half an hour", () => {
    expect(iso(calendarIntervals("Australia/Lord_Howe", new Date("2026-01-01T00:00:00Z"), new Date("2027-01-01T00:00:00Z")))).toEqual([
      ["2026-01-01T00:00:00.000Z", "2026-04-04T15:00:00.000Z", 39600],
      ["2026-04-04T15:00:00.000Z", "2026-10-03T15:30:00.000Z", 37800],
      ["2026-10-03T15:30:00.000Z", "2027-01-01T00:00:00.000Z", 39600],
    ]);
  });

  test("Kathmandu changed from +5:30 to +5:45 in 1986, Taipei and Kolkata hold one offset", () => {
    expect(iso(calendarIntervals("Asia/Kathmandu", new Date("1985-01-01T00:00:00Z"), new Date("1990-01-01T00:00:00Z")))).toEqual([
      ["1985-01-01T00:00:00.000Z", "1985-12-31T18:30:00.000Z", 19800],
      ["1985-12-31T18:30:00.000Z", "1990-01-01T00:00:00.000Z", 20700],
    ]);
    expect(iso(calendarIntervals("Asia/Taipei", new Date("2000-01-01T00:00:00Z"), new Date("2100-01-01T00:00:00Z")))).toEqual([
      ["2000-01-01T00:00:00.000Z", "2100-01-01T00:00:00.000Z", 28800],
    ]);
    expect(calendarIntervals("Asia/Kolkata", new Date("2000-01-01T00:00:00Z"), new Date("2100-01-01T00:00:00Z"))).toHaveLength(1);
  });

  test("every local midnight falls where the interval's offset puts it", () => {
    for (const timezone of ["America/New_York", "Asia/Kathmandu", "Australia/Lord_Howe"]) {
      const intervals = calendarIntervals(timezone, new Date("2026-01-01T00:00:00Z"), new Date("2027-01-01T00:00:00Z"));
      for (let day = Date.UTC(2026, 0, 2); day < Date.UTC(2026, 11, 31); day += 86_400_000) {
        const date = new Date(day).toISOString().slice(0, 10);
        const midnight = localMidnight(date, timezone);
        const interval = intervals.find((entry) => entry.validFrom <= midnight && midnight < entry.validTo)!;
        expect(new Date(midnight.getTime() + interval.offsetSeconds * 1000).toISOString().slice(0, 10)).toBe(date);
        expect(localDate(midnight, timezone)).toBe(date);
      }
    }
  });
});
