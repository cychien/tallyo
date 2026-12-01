import { describe, expect, it } from "vitest";

import { emptyUsage, meterCosts, sharedFeeShare } from "./allocate.js";
import { untilDate } from "./period.js";

const usage = (values: Partial<ReturnType<typeof emptyUsage>>) => ({ ...emptyUsage(), ...values });

describe("meterCosts", () => {
  it("charges nothing while the account stays within the included quota", () => {
    const costs = meterCosts(usage({ doGbSeconds: 390_000 }), usage({ doGbSeconds: 50_000 }));
    expect(costs.find((c) => c.meter === "doGbSeconds")).toMatchObject({ accountCharge: 0, tallyoCharge: 0 });
  });

  it("splits the account's overage by each project's share of the usage", () => {
    const costs = meterCosts(usage({ doGbSeconds: 1_400_000 }), usage({ doGbSeconds: 350_000 }));
    const duration = costs.find((c) => c.meter === "doGbSeconds")!;
    expect(duration.accountCharge).toBeCloseTo(12.5);
    expect(duration.tallyoCharge).toBeCloseTo(3.125);
  });
});

describe("sharedFeeShare", () => {
  it("weighs each meter by its list price", () => {
    const account = usage({ workerRequests: 1e6, doGbSeconds: 100_000 });
    const tallyo = usage({ workerRequests: 1e6 });
    expect(sharedFeeShare(account, tallyo)).toBeCloseTo(0.3 / (0.3 + 1.25));
  });

  it("is zero for an idle account", () => {
    expect(sharedFeeShare(emptyUsage(), emptyUsage())).toBe(0);
  });
});

describe("untilDate", () => {
  it("keeps a month's end at midnight", () => {
    expect(untilDate(new Date("2026-12-01T00:00:00Z"))).toBe("2026-12-01");
  });

  it("includes today while the month is still running", () => {
    expect(untilDate(new Date("2026-12-01T08:30:00Z"))).toBe("2026-12-02");
  });
});
