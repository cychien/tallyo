import { describe, expect, it } from "vitest";

import { comparesPrevious, customDates, customRange, intervalOf, parseRange, rangeOf, reportSearchSchema } from "./search.js";

describe("picked ranges", () => {
  it("reads only real, ordered dates", () => {
    expect(customDates("2026-11-01..2026-11-10")).toEqual({ from: "2026-11-01", to: "2026-11-10" });
    expect(customDates("2026-11-10..2026-11-01")).toBeNull();
    expect(customDates("2026-02-30..2026-03-01")).toBeNull();
    expect(customDates("30d")).toBeNull();
    expect(customRange("2026-11-10", "2026-11-01")).toBe("2026-11-01..2026-11-10");
  });

  it("parse from the URL, falling back to 30 days", () => {
    expect(reportSearchSchema.parse({ range: "2026-11-01..2026-11-10" }).range).toBe("2026-11-01..2026-11-10");
    expect(reportSearchSchema.parse({ range: "2026-11-01..nope" }).range).toBe("30d");
    expect(parseRange("today")).toBe("today");
    expect(parseRange("someday")).toBeUndefined();
  });

  it("query their dates and pick a bucket the way presets do", () => {
    expect(rangeOf("2026-11-01..2026-11-10")).toEqual({ from: "2026-11-01", to: "2026-11-10" });
    expect(intervalOf({ range: "2026-11-05..2026-11-05" })).toBe("hour");
    expect(intervalOf({ range: "2026-08-01..2026-10-31" })).toBe("day");
    expect(intervalOf({ range: "2026-01-01..2026-11-10" })).toBe("week");
  });

  it("compare with the period before, as every range but all time does", () => {
    expect(comparesPrevious("2026-11-01..2026-11-10")).toBe(true);
    expect(comparesPrevious("30d")).toBe(true);
    expect(comparesPrevious("all_time")).toBe(false);
  });
});
