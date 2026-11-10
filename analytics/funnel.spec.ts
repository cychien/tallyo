import { beforeAll, describe, expect, test } from "vitest";

import { type FxRate, referenceData, Seed, siteHandle, writeFxRates } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, testClickHouse } from "../test/clickhouse.js";
import type { GoalId } from "../tenancy/index.js";
import { analyticsClickHouse } from "./clickhouse.js";
import { type AnalyticsDeps, runQuery } from "./engine.js";
import { type FunnelResult, type ReportDefinitionInput, reportDefinitionSchema } from "./model.js";
import { evaluateReference, type ReferenceData } from "./reference.js";
import type { GoalRecord } from "./resolve.js";

/**
 * A9: funnels with repeated steps, out-of-order arrival, the window boundary, identity merges, and
 * a channel filter and breakdown, against the reference and with the counts pinned.
 */
const SITE = 43;
const NOW = new Date("2026-11-05T04:00:00Z");
const OCTOBER = { from: "2026-10-01", to: "2026-10-31" } as const;
const SIGNUP = "goal_fsignup1" as GoalId;
const GOALS = new Map<GoalId, GoalRecord>([
  [SIGNUP, { id: SIGNUP, name: "Signup", matcher: { kind: "event", event: "signup", where: [] }, deletedAt: null }],
]);
const FX: FxRate[] = [
  { day: "2026-01-01", currency: "USD", perUsd: 1 },
  { day: "2026-01-01", currency: "TWD", perUsd: 32 },
];

const PRICING = { kind: "pageview", path: "/pricing*" } as const;
const PURCHASE = { kind: "event", event: "purchase" } as const;

let deps: AnalyticsDeps;
let data: ReferenceData;

beforeAll(async () => {
  const ch = await testClickHouse();
  const pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, FX);
  const seed = new Seed(SITE);
  // ann: pricing, signup, purchase in one Paid Search visit.
  seed.visit({ who: "ann", at: "2026-10-02T10:00:00+08:00", channel: "Paid Search", referrer: "google.com", events: [{ path: "/pricing" }, { name: "signup", after: 2 }, { name: "purchase", after: 5, revenue: { orderId: "F1", amount: 990, currency: "TWD" } }] });
  // ben: views pricing twice, never signs up (repeated-step funnels count him, signup funnels stop).
  seed.visit({ who: "ben", at: "2026-10-03T10:00:00+08:00", channel: "Organic Social", referrer: "line.me", events: [{ path: "/pricing" }, { path: "/pricing/pro", after: 3 }] });
  // cara: signs up before seeing pricing (out of order for the funnel), then pricing, then signs up again.
  seed.visit({ who: "cara", at: "2026-10-04T10:00:00+08:00", events: [{ name: "signup" }, { path: "/pricing", after: 1 }] });
  seed.visit({ who: "cara", at: "2026-10-06T10:00:00+08:00", events: [{ name: "signup" }] });
  // dan: pricing on a phone from an ad, signup on a laptop after login (identity merge).
  seed.visit({ who: "dan-phone", at: "2026-10-05T09:00:00+08:00", channel: "Paid Social", referrer: "facebook.com", events: [{ path: "/pricing" }] });
  seed.identify("dan-phone", "dan", "2026-10-05T09:01:00+08:00");
  seed.visit({ who: "dan", anon: "dan-laptop", at: "2026-10-08T21:00:00+08:00", events: [{ path: "/" }, { name: "signup", after: 1 }] });
  // eve: signup exactly 30 days after pricing (inside the default window); fay: 30 days and 1 ms (outside).
  seed.visit({ who: "eve", at: "2026-10-01T00:00:00.000+08:00", channel: "Email", events: [{ path: "/pricing", after: 0 }] });
  seed.visit({ who: "eve", at: "2026-10-31T00:00:00.000+08:00", events: [{ name: "signup", after: 0 }] });
  seed.visit({ who: "fay", at: "2026-10-01T00:00:00.000+08:00", channel: "Email", events: [{ path: "/pricing", after: 0 }] });
  seed.visit({ who: "fay", at: "2026-10-31T00:00:00.001+08:00", events: [{ name: "signup", after: 0 }] });
  // gus: pricing in October, signup on November 3 (later steps run past the range, within the window).
  seed.visit({ who: "gus", at: "2026-10-30T12:00:00+08:00", channel: "Organic Search", referrer: "google.com.tw", events: [{ path: "/pricing" }] });
  seed.visit({ who: "gus", at: "2026-11-03T12:00:00+08:00", events: [{ name: "signup" }] });
  // hal: a Direct pricing visit credited to his earlier Paid Search ad under last non-direct.
  seed.visit({ who: "hal", at: "2026-09-20T12:00:00+08:00", channel: "Paid Search", referrer: "google.com", landing: "/ads" });
  seed.visit({ who: "hal", at: "2026-10-09T12:00:00+08:00", events: [{ path: "/pricing" }, { name: "signup", after: 3 }] });
  // ivy: upgrade 60 days after the trial (past 2^32 ms); jon: exactly 90 days (inside the maximum window); kit: 90 days and 1 ms (outside).
  seed.visit({ who: "ivy", at: "2026-10-01T00:00:00.000+08:00", events: [{ name: "trial_start", after: 0 }] });
  seed.visit({ who: "ivy", at: "2026-11-30T00:00:00.000+08:00", events: [{ name: "upgrade", after: 0 }] });
  seed.visit({ who: "jon", at: "2026-10-01T00:00:00.000+08:00", events: [{ name: "trial_start", after: 0 }] });
  seed.visit({ who: "jon", at: "2026-12-30T00:00:00.000+08:00", events: [{ name: "upgrade", after: 0 }] });
  seed.visit({ who: "kit", at: "2026-10-01T00:00:00.000+08:00", events: [{ name: "trial_start", after: 0 }] });
  seed.visit({ who: "kit", at: "2026-12-30T00:00:00.001+08:00", events: [{ name: "upgrade", after: 0 }] });
  await seed.write(pipeline);
  // A server signup for ben arriving late, timestamped before his pricing views: it cannot complete the funnel.
  const late = new Seed(SITE);
  late.serverEvent("ben", "2026-10-03T09:00:00+08:00", { name: "signup" });
  await late.write(pipeline);
  deps = {
    clickhouse: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")),
    goals: async (_, ids) => ids.flatMap((id) => (GOALS.get(id) ? [GOALS.get(id)!] : [])),
    now: () => NOW,
  };
  data = await referenceData(ch.owner, { chId: SITE, timezone: "Asia/Taipei", currency: "TWD" }, GOALS, FX);
}, 60_000);

async function funnel(input: ReportDefinitionInput): Promise<FunnelResult> {
  const definition = reportDefinitionSchema.parse(input);
  const actual = await runQuery(deps, siteHandle(SITE), definition);
  const expected = evaluateReference(data, definition, NOW);
  const strip = (result: typeof actual) => ({ ...result, meta: undefined });
  expect(strip(actual)).toEqual(strip(expected));
  if (actual.kind !== "funnel") throw new Error("funnel expected");
  return actual;
}

describe("A9 funnels", () => {
  test("pricing -> signup -> purchase, with the window running past the range and identity merged", async () => {
    const result = await funnel({ range: OCTOBER, report: { kind: "funnel", steps: [{ match: PRICING }, { goal: SIGNUP }, { match: PURCHASE }] } });
    // pricing: ann, ben, cara, dan, eve, fay, gus, hal = 8; signup after it within 30 d: ann, cara, dan,
    // eve (exactly 30 d), gus (November), hal = 6; purchase after that: ann = 1.
    // pricing to signup: ann 2 min, hal 3 min, cara 2 d - 1 min, dan 3.5 d + 1 min, gus 4 d, eve 30 d; the
    // median is the mean of the middle two. signup to purchase: ann 3 min.
    expect(result.total).toEqual({ counts: [8, 6, 1], conversion: 1 / 8, medianSeconds: [(172_740 + 302_460) / 2, 180] });
    expect(result.steps).toEqual([{ label: "Pageview /pricing*" }, { label: "Signup" }, { label: "purchase" }]);
  });

  test("repeated steps need two events", async () => {
    const result = await funnel({ range: OCTOBER, report: { kind: "funnel", steps: [{ match: PRICING }, { match: PRICING }] } });
    // only ben viewed pricing twice, 3 minutes apart
    expect(result.total).toMatchObject({ counts: [8, 1], medianSeconds: [180] });
  });

  test("a step nobody made has no median time", async () => {
    const result = await funnel({ range: OCTOBER, report: { kind: "funnel", steps: [{ match: PURCHASE }, { match: PRICING }, { goal: SIGNUP }] } });
    expect(result.total).toEqual({ counts: [1, 0, 0], conversion: 0, medianSeconds: [null, null] });
  });

  test("times follow the attempt that reached the furthest step", async () => {
    // signup -> pricing -> signup: ben's late server signup is an hour before his pricing; cara's first
    // signup reaches step 3 (pricing a minute later, signup again 2 days - 1 minute after that), her second does not.
    const result = await funnel({ range: OCTOBER, report: { kind: "funnel", steps: [{ goal: SIGNUP }, { match: PRICING }, { goal: SIGNUP }] } });
    expect(result.total).toMatchObject({ counts: [7, 2, 1], medianSeconds: [(60 + 3600) / 2, 172_740] });
  });

  test("a shorter window drops slow converters", async () => {
    const result = await funnel({ range: OCTOBER, report: { kind: "funnel", steps: [{ match: PRICING }, { goal: SIGNUP }], window: { days: 7 } } });
    // within 7 days: ann, cara (2 days later), dan (3 days), gus (4 days), hal = 5
    expect(result.total.counts).toEqual([8, 5]);
  });

  test("windows beyond 49 days count slow converters up to the 90 day maximum", async () => {
    const steps = [{ match: { kind: "event", event: "trial_start" } }, { match: { kind: "event", event: "upgrade" } }] as const;
    const widest = await funnel({ range: OCTOBER, report: { kind: "funnel", steps: [...steps], window: { days: 90 } } });
    expect(widest.total.counts).toEqual([3, 2]);
    const wide = await funnel({ range: OCTOBER, report: { kind: "funnel", steps: [...steps], window: { days: 60 } } });
    expect(wide.total.counts).toEqual([3, 1]);
    const narrow = await funnel({ range: OCTOBER, report: { kind: "funnel", steps: [...steps], window: { days: 45 } } });
    expect(narrow.total.counts).toEqual([3, 0]);
  });

  test("a channel breakdown credits step 1 by the model, and a channel filter matches its row", async () => {
    for (const attribution of ["last_non_direct", "first_touch", "converting_session"] as const) {
      const broken = await funnel({ range: OCTOBER, attribution, report: { kind: "funnel", steps: [{ match: PRICING }, { goal: SIGNUP }], breakdown: "channel" } });
      for (const row of broken.breakdown!.rows) {
        const filtered = await funnel({ range: OCTOBER, attribution, filters: [{ dimension: "channel", op: "is", values: [row.value] }], report: { kind: "funnel", steps: [{ match: PRICING }, { goal: SIGNUP }] } });
        expect({ attribution, channel: row.value, counts: filtered.total.counts }).toEqual({ attribution, channel: row.value, counts: row.counts });
      }
    }
    const lastNonDirect = await funnel({ range: OCTOBER, report: { kind: "funnel", steps: [{ match: PRICING }, { goal: SIGNUP }], breakdown: "channel" } });
    expect(lastNonDirect.breakdown!.rows.find((row) => row.value === "Paid Search")).toMatchObject({ counts: [2, 2], medianSeconds: [(120 + 180) / 2] });
    expect(Object.fromEntries(lastNonDirect.breakdown!.rows.map((row) => [row.value, row.counts]))).toEqual({
      "Paid Search": [2, 2],
      Email: [2, 1],
      Direct: [1, 1],
      "Organic Social": [1, 0],
      "Paid Social": [1, 1],
      "Organic Search": [1, 1],
    });
  });

  test("breakdowns by an event-level dimension and by a custom property", async () => {
    await funnel({ range: OCTOBER, attribution: "converting_session", report: { kind: "funnel", steps: [{ match: PRICING }, { goal: SIGNUP }], breakdown: "page" } });
    await funnel({ range: OCTOBER, report: { kind: "funnel", steps: [{ match: PRICING }, { goal: SIGNUP }], breakdown: { property: "plan" }, breakdownLimit: 3 } });
  });

  test("a funnel naming a deleted goal answers with the issue and no counts", async () => {
    const definition = reportDefinitionSchema.parse({ range: OCTOBER, report: { kind: "funnel", steps: [{ match: PRICING }, { goal: "goal_missing01" }] } });
    const result = await runQuery(deps, siteHandle(SITE), definition);
    expect(result).toMatchObject({ kind: "funnel", issues: [{ kind: "goal_not_found", goalId: "goal_missing01" }], steps: [], total: { counts: [], conversion: null } });
  });
});
