import { beforeAll, describe, expect, test } from "vitest";

import type { Currency } from "../ingest/index.js";
import { type FxRate, referenceData, Seed, siteHandle, writeFxRates } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import type { ClickHouseHttp } from "../clickhouse/index.js";
import type { GoalId } from "../tenancy/index.js";
import { enforceRetention } from "../workers/pipeline/maintenance.js";
import { squash } from "../workers/pipeline/squash.js";
import { analyticsClickHouse } from "./clickhouse.js";
import { type AnalyticsDeps, runQuery } from "./engine.js";
import { type QueryResult, type ReportDefinitionInput, reportDefinitionSchema } from "./model.js";
import { evaluateReference } from "./reference.js";
import type { GoalRecord } from "./resolve.js";

const SITE = 44;
const NOW = new Date("2026-11-05T04:00:00Z");
const SIGNUP = "goal_esignup1" as GoalId;
const GOALS = new Map<GoalId, GoalRecord>([
  [SIGNUP, { id: SIGNUP, name: "Signup", matcher: { kind: "event", event: "signup", where: [] }, deletedAt: null }],
]);
const FX: FxRate[] = [
  { day: "2026-01-01", currency: "USD", perUsd: 1 },
  { day: "2026-01-01", currency: "TWD", perUsd: 32 },
  { day: "2026-10-10", currency: "TWD", perUsd: 31 },
  { day: "2026-01-01", currency: "JPY", perUsd: 150 },
  { day: "2026-10-20", currency: "JPY", perUsd: 140 },
];
const SETTINGS: readonly { timezone: string; currency: Currency }[] = [
  { timezone: "Asia/Taipei", currency: "TWD" },
  { timezone: "America/New_York", currency: "USD" },
  { timezone: "Asia/Kolkata", currency: "TWD" },
  { timezone: "Asia/Kathmandu", currency: "JPY" },
];
const AUTUMN = { from: "2026-09-01", to: "2026-11-04" } as const;
const MARCH = { from: "2026-03-01", to: "2026-03-31" } as const;
const METRICS = ["visitors", "sessions", "pageviews", "bounce_rate", "orders", "revenue", "paying_visitors", { goal: SIGNUP, measure: "rate" }] as const;
const FIRST_TOUCH_RANKING: ReportDefinitionInput = { range: AUTUMN, attribution: "first_touch", report: { kind: "ranking", dimension: "channel", metrics: [...METRICS] } };
const DEFINITIONS: readonly ReportDefinitionInput[] = [
  { range: AUTUMN, report: { kind: "trend", interval: "day", metrics: [...METRICS] } },
  { range: AUTUMN, report: { kind: "trend", interval: "week", metrics: [...METRICS] } },
  { range: MARCH, report: { kind: "trend", interval: "day", metrics: [...METRICS] } },
  { range: { from: "2026-11-01", to: "2026-11-02" }, report: { kind: "trend", interval: "hour", metrics: [...METRICS] } },
  { range: { from: "2026-03-08", to: "2026-03-09" }, report: { kind: "trend", interval: "hour", metrics: [...METRICS] } },
  { range: { from: "2026-10-09", to: "2026-10-10" }, report: { kind: "trend", interval: "hour", metrics: [...METRICS] } },
  { range: { from: "2026-11-01", to: "2026-11-01" }, report: { kind: "trend", interval: "minute", metrics: [...METRICS] } },
  { range: { from: "2026-10-01", to: "2026-10-04" }, filters: [{ dimension: "channel", op: "is", values: ["Paid Search"] }], report: { kind: "trend", interval: "hour", metrics: [...METRICS] } },
  { range: AUTUMN, attribution: "last_non_direct", report: { kind: "ranking", dimension: "channel", metrics: [...METRICS] } },
  { range: AUTUMN, attribution: "converting_session", filters: [{ dimension: "country", op: "is", values: ["TW"] }], report: { kind: "ranking", dimension: "page", metrics: [...METRICS] } },
  FIRST_TOUCH_RANKING,
  {
    range: AUTUMN,
    attribution: "last_non_direct",
    report: { kind: "funnel", steps: [{ match: { kind: "pageview", path: "/pricing" } }, { goal: SIGNUP }, { match: { kind: "event", event: "purchase" } }], breakdown: "channel" },
  },
];

let ch: TestClickHouse;
let pipeline: ClickHouseHttp;
let deps: AnalyticsDeps;

const PRICING_THEN_SIGNUP = [{ path: "/pricing" }, { name: "signup", after: 2 }];

function seedDstShifts(seed: Seed): void {
  seed.visit({ who: "dst-a", at: "2026-03-08T04:59:00Z", channel: "Email", events: PRICING_THEN_SIGNUP });
  seed.visit({ who: "dst-b", at: "2026-03-08T05:00:00Z", events: PRICING_THEN_SIGNUP });
  seed.visit({ who: "dst-c", at: "2026-03-08T06:30:00Z", channel: "Paid Search", referrer: "google.com" });
  seed.visit({ who: "dst-c", at: "2026-03-08T07:30:00Z", events: [{ path: "/checkout" }, { name: "purchase", revenue: { orderId: "DST1", amount: 50, currency: "USD" } }] });
  seed.visit({ who: "dst-d", at: "2026-03-09T03:59:00Z" });
  seed.visit({ who: "dst-d", at: "2026-03-09T04:00:00Z" });
  seed.visit({ who: "fall-a", at: "2026-11-01T05:30:00Z", channel: "Organic Social", referrer: "line.me", events: PRICING_THEN_SIGNUP });
  seed.visit({ who: "fall-b", at: "2026-11-01T06:30:00Z", events: [{ name: "purchase", revenue: { orderId: "FALL1", amount: 900, currency: "TWD" } }] });
  seed.visit({ who: "fall-c", at: "2026-11-02T04:59:00Z" });
  seed.visit({ who: "fall-c", at: "2026-11-02T05:00:00Z" });
}

function seedHalfHourZoneMidnights(seed: Seed): void {
  for (const [who, at] of [["kol-a", "2026-10-09T18:29:00Z"], ["kol-b", "2026-10-09T18:30:00Z"], ["ktm-a", "2026-10-09T18:14:00Z"], ["ktm-b", "2026-10-09T18:15:00Z"]] as const) {
    seed.visit({ who, at, channel: "Referral", referrer: "blog.example.org", events: [{ path: "/pricing" }, { name: "purchase", revenue: { orderId: `Z-${who}`, amount: 120, currency: "JPY" } }] });
  }
}

function seedCurrencyChanges(seed: Seed): void {
  for (const [day, currency] of [["2026-10-09", "TWD"], ["2026-10-11", "TWD"], ["2026-10-19", "JPY"], ["2026-10-21", "JPY"], ["2026-10-12", "USD"]] as const) {
    seed.visit({ who: `fx-${day}`, at: `${day}T12:00:00Z`, channel: "Paid Social", referrer: "facebook.com", events: [{ path: "/checkout" }, { name: "purchase", revenue: { orderId: `FX-${day}`, amount: 1000, currency } }] });
  }
}

function seedCrossDeviceMerge(seed: Seed): void {
  seed.visit({ who: "mrg-phone", at: "2026-10-01T09:00:00+08:00", channel: "Paid Search", referrer: "google.com", events: PRICING_THEN_SIGNUP });
  seed.visit({ who: "mrg-laptop", at: "2026-10-03T21:00:00+08:00", events: [{ path: "/PRICING_THEN_SIGNUP" }, { name: "purchase", after: 4, revenue: { orderId: "M1", amount: 1500, currency: "TWD" } }] });
  seed.identify("mrg-laptop", "mrg-user", "2026-10-03T21:10:00+08:00");
  seed.identify("mrg-phone", "mrg-user", "2026-10-04T08:00:00+08:00");
}

function seedRetentionEdge(seed: Seed): void {
  seed.visit({ who: "ret-a", at: "2026-09-06T03:59:00Z", channel: "Email", events: PRICING_THEN_SIGNUP });
  seed.visit({ who: "ret-b", at: "2026-09-06T04:00:00Z", channel: "Email", events: PRICING_THEN_SIGNUP });
  seed.visit({ who: "ret-ft", at: "2026-09-02T10:00:00Z", channel: "Paid Search", referrer: "google.com" });
  seed.visit({ who: "ret-ft", at: "2026-10-15T10:00:00Z", channel: "Organic Search", referrer: "google.com.tw", events: [{ path: "/PRICING_THEN_SIGNUP" }, { name: "purchase", revenue: { orderId: "RFT1", amount: 300, currency: "TWD" } }] });
}

function seedEdges(seed: Seed): void {
  seedDstShifts(seed);
  seedHalfHourZoneMidnights(seed);
  seedCurrencyChanges(seed);
  seedCrossDeviceMerge(seed);
  seedRetentionEdge(seed);
}

beforeAll(async () => {
  ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, FX);
  const seed = new Seed(SITE);
  seedEdges(seed);
  await seed.write(pipeline);
  const analytics = analyticsClickHouse(roleCredentials(ch, "tallyo_analytics"));
  deps = {
    clickhouse: { run: (query, options) => analytics.run(query, { ...options, cacheSeconds: 0 }) },
    goals: async (_, ids) => ids.flatMap((id) => (GOALS.get(id) ? [GOALS.get(id)!] : [])),
    now: () => NOW,
  };
}, 60_000);

function comparable(result: QueryResult) {
  const round = (value: unknown): unknown =>
    typeof value === "number" ? Math.round(value * 1e6) / 1e6 : Array.isArray(value) ? value.map(round) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, round(v)])) : value;
  const { meta, ...rest } = result as QueryResult & { meta: { direct?: unknown } };
  return round({ ...rest, direct: meta.direct ?? null });
}

async function compare(definitions: readonly ReportDefinitionInput[]): Promise<void> {
  for (const settings of SETTINGS) {
    const data = await referenceData(ch.owner, { chId: SITE, ...settings }, GOALS, FX);
    for (const input of definitions) {
      const definition = reportDefinitionSchema.parse(input);
      const actual = await runQuery(deps, siteHandle(SITE, settings.timezone, settings.currency), definition);
      const expected = evaluateReference(data, definition, NOW);
      expect(comparable(actual), `${settings.timezone} ${settings.currency}: ${JSON.stringify(input)}`).toEqual(comparable(expected));
    }
  }
}

describe("edge-shaped seeds agree with the reference", { timeout: 120_000 }, () => {
  test("before the squash, with the merge pending", async () => {
    const [pending] = await ch.owner.select<{ n: string }>(`SELECT count() AS n FROM person_overrides_pending WHERE site_id = ${SITE}`, new Map());
    expect(Number(pending!.n)).toBeGreaterThan(0);
    await compare(DEFINITIONS);
  });

  test("after the squash, and after a late event lands for the merged person", async () => {
    await squash(pipeline, new Date(Date.now() + 60 * 60_000));
    await compare(DEFINITIONS);
    const late = new Seed(SITE);
    late.visit({ who: "mrg-phone", at: "2026-10-02T09:00:00+08:00", channel: "Email", events: [{ path: "/pricing" }, { name: "signup", after: 1 }] });
    late.serverEvent("mrg-user", "2026-10-03T21:30:00+08:00", { name: "purchase", revenue: { orderId: "M2", amount: 200, currency: "USD" } });
    await late.write(pipeline);
    await compare(DEFINITIONS);
  });

  test("after retention cuts the site's history", async () => {
    await ch.owner.insert("site_policies", [{ site_id: SITE, org_id: "org_edges", retention_days: 60, period_start: "2026-10-01 00:00:00", version: "1" }]);
    expect(await enforceRetention(pipeline, NOW, 1125)).toEqual({ sites: 1, partitions: [] });
    await compare(DEFINITIONS.filter((definition) => definition !== FIRST_TOUCH_RANKING));
  });

  test("after retention, first touch is the device's earliest retained entry", async () => {
    await compare([FIRST_TOUCH_RANKING]);
  });
});
