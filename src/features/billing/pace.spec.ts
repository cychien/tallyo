import { describe, expect, test } from "vitest";

import { dayLimitReached, daysUntil, paceOf, recommendedPlan, roughly, roundEstimate } from "./pace.js";

const DAY = 86_400_000;
const start = Date.parse("2026-11-03T00:00:00Z");
const billing = (events: number, asOfDays: number, collecting = true) => ({
  period: { start: new Date(start).toISOString(), end: new Date(start + 14 * DAY).toISOString() },
  usage: { events, asOf: new Date(start + asOfDays * DAY).toISOString(), percent: 0, bySite: [] },
  collecting,
});
const PLANS = [
  { id: "growth", monthlyEvents: 1_000_000 },
  { id: "starter", monthlyEvents: 100_000 },
  { id: "scale", monthlyEvents: 10_000_000 },
];

describe("the usage pace", () => {
  test("projects the period's end and a month from the days so far", () => {
    const pace = paceOf(billing(20_000, 5), start + 5 * DAY)!;
    expect(pace.days).toBe(5);
    expect(pace.perDay).toBe(4000);
    expect(pace.atPeriodEnd).toBe(56_000);
    expect(pace.monthly).toBe(120_000);
  });

  test("waits for a full day, and has none while collection is stopped", () => {
    expect(paceOf(billing(500, 0.5), start + 0.5 * DAY)).toBeNull();
    expect(paceOf(billing(20_000, 5, false), start + 5 * DAY)).toBeNull();
  });
});

describe("the recommended plan", () => {
  test("is the smallest that holds a month with room to spare", () => {
    expect(recommendedPlan(PLANS, 30_000)?.id).toBe("starter");
    expect(recommendedPlan(PLANS, 95_000)?.id).toBe("growth");
    expect(recommendedPlan(PLANS, 130_000)?.id).toBe("growth");
  });

  test("is the largest when nothing holds the pace", () => {
    expect(recommendedPlan(PLANS, 50_000_000)?.id).toBe("scale");
  });
});

test("a plan runs out on the day the pace reaches its limit", () => {
  expect(dayLimitReached(100_000, 4300)).toBe(24);
  expect(dayLimitReached(1_000_000, 4300)).toBeNull();
  expect(dayLimitReached(100_000, 0)).toBeNull();
});

test("days left round up and stop at zero", () => {
  expect(daysUntil(new Date(start + 2.2 * DAY).toISOString(), start)).toBe(3);
  expect(daysUntil(new Date(start - DAY).toISOString(), start)).toBe(0);
});

test("estimates round coarser as they grow", () => {
  expect(roundEstimate(48)).toBe(48);
  expect(roundEstimate(483)).toBe(480);
  expect(roundEstimate(61_234)).toBe(61_200);
  expect(roundEstimate(837_456)).toBe(837_000);
});

test("a monthly rate keeps two significant figures", () => {
  expect(roughly(131_072)).toBe(130_000);
  expect(roughly(103)).toBe(100);
  expect(roughly(7)).toBe(7);
  expect(roughly(0)).toBe(0);
});
