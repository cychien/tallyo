import { describe, test } from "vitest";

/**
 * The analytics oracles. Each seeds edge-shaped events through the pipeline into a real ClickHouse
 * (the migrations in clickhouse/), runs `runQuery`, and compares with `evaluateReference`.
 */
describe("reports match the reference implementation", () => {
  test.todo("A7 UV, sessions, goal CRs, revenue, paying visitors, RPV; duplicate order_id; mixed currencies; zero visitors -> null rates");
  test.todo("A8 every ranking dimension under every attribution model, sorted by any metric");
  test.todo("A8/D49 the 90-day lookback is measured per conversion: a touch 90 d before a conversion credits it, one 90 d + 1 ms before does not, at both ends of the range; meta.direct matches the reference");
  test.todo("A8 geo (event-level) rankings credit the entry row under last_non_direct and first_touch, the conversion row under converting_session, including a session whose geo changes mid-way");
  test.todo("A8 last_non_direct across devices: a later non-Direct touch on another merged device wins over the converting device's own");
  test.todo("A9/D19 funnel breakdown by an event-level dimension and by a custom property");
  test.todo("A9 funnels: repeated steps, out-of-order events, the 30-day default window boundary, identity merges, a channel filter and breakdown");
  test.todo("A10 property: random filter sets give consistent results across trend, ranking and funnel, and a filtered trend's conversions equal the matching ranking row under each model");
  test.todo("A11 a saved report naming a deleted goal runs and lists it under issues");
  test.todo("A16 a server-API payment with the browser's distinct_id is credited to that visitor's channel");
  test.todo("A5 anonymous -> login -> second device is one visitor, and the pre-login source is credited");
  test.todo("A23 a purchase with an email on a phone and another with the same email on a laptop, on a site that never calls identify, is one visitor");
});

describe("budgets", () => {
  test.todo("A3 30-day query with filters and a breakdown on a 10M-events/month site: p95 under 2 s from Taiwan");
  test.todo("A3 the filtered overview under last_non_direct (prototype section 11's heaviest query) with 90 days of history, at the profile's max_threads = 2, on the real box");
  test.todo("site_events view adds no measurable cost over the base table on q4/q7 (first measurement)");
});
