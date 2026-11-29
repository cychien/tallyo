import { describe, expect, it } from "vitest";

import { defaultCurrency, timezoneOptions } from "./site-options.js";

describe("a new site's defaults", () => {
  it("reports in the currency of its owner's zone", () => {
    expect(defaultCurrency("Asia/Taipei")).toBe("TWD");
    expect(defaultCurrency("Asia/Shanghai")).toBe("CNY");
    expect(defaultCurrency("Asia/Hong_Kong")).toBe("HKD");
    expect(defaultCurrency("America/New_York")).toBe("USD");
    expect(defaultCurrency("America/Toronto")).toBe("CAD");
    expect(defaultCurrency("Europe/Paris")).toBe("EUR");
    expect(defaultCurrency("Europe/London")).toBe("GBP");
    expect(defaultCurrency("Australia/Sydney")).toBe("AUD");
  });

  it("falls back to the app language's currency for a zone it cannot place", () => {
    expect(defaultCurrency("Pacific/Auckland")).toBe("TWD");
  });

  it("offers the browser's zone even when it is not a common one", () => {
    expect(timezoneOptions("Pacific/Auckland").map((zone) => zone.value)).toContain("Pacific/Auckland");
  });
});
