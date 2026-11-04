import { beforeAll, describe, expect, test } from "vitest";

import { LOOKBACK_MS } from "../clickhouse/conversion-days.js";
import type { ClickHouseHttp } from "../clickhouse/index.js";
import { calendarRows } from "../edge/index.js";
import { referenceData, Seed, siteHandle, writeFxRates } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import { CHANNELS, FX, GOALS as SITE_GOALS, generate, PRO, prng, SIGNUP } from "../test/random-site.js";
import type { GoalId, SiteHandle } from "../tenancy/index.js";
import { rebuildRollups } from "../workers/pipeline/calendar.js";
import { buildConversionRollups } from "../workers/pipeline/conversions.js";
import { squash } from "../workers/pipeline/squash.js";
import { LAST_NON_DIRECT_LOOKBACK_DAYS } from "./catalog.js";
import { analyticsClickHouse } from "./clickhouse.js";
import { type AnalyticsDeps, runQuery } from "./engine.js";
import { type QueryResult, type ReportDefinitionInput, reportDefinitionSchema } from "./model.js";
import { planConversions, planFunnel } from "./plan.js";
import { evaluateReference } from "./reference.js";
import { resolveQuery } from "./resolve.js";

const SITE = 46;
const PURCHASE = "goal_purchase46" as GoalId;
const GOALS = new Map([...SITE_GOALS, [PURCHASE, { id: PURCHASE, name: "Purchase", matcher: { kind: "event" as const, event: "purchase", where: [] }, deletedAt: null }]]);
const NOW = new Date("2026-11-05T04:00:00Z");

let ch: TestClickHouse;
let pipeline: ClickHouseHttp;
let deps: AnalyticsDeps;
let site: SiteHandle;

beforeAll(async () => {
  ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, FX);
  await ch.owner.insert("site_calendars", calendarRows(SITE, { timezone: "Asia/Taipei", gen: 1 }, new Date(Date.now() - 60 * 60_000)));
  await ch.owner.command("SYSTEM RELOAD DICTIONARY site_calendar_dict");
  await ch.owner.insert("site_policies", [{ site_id: SITE, org_id: "org_conv", retention_days: 1125, period_start: "2026-10-01 00:00:00", version: "1", timezone: "Asia/Taipei" }]);
  const seed = new Seed(SITE);
  generate(seed, prng(20261103));
  await seed.write(pipeline);
  // An order whose first stored row is on 2026-09-20; a row of it from 2026-09-01 lands after the build.
  const multi = new Seed(SITE);
  multi.serverEvent("anon-8-0", "2026-09-20T10:00:00Z", { name: "purchase", revenue: { orderId: "MULTI", amount: 300, currency: "TWD" } });
  await multi.write(pipeline);
  const merges = new Seed(SITE);
  for (const person of [2, 3, 7, 11]) merges.identify(`anon-${person}-0`, `late-user-${person % 2}`, "2026-11-01T10:00:00Z");
  await merges.write(pipeline);
  await rebuildRollups(pipeline, new Date(Date.now() + 10 * 60_000));
  const [built] = await ch.owner.select<{ build: number }>(`SELECT min(build) AS build FROM rollup_builds FINAL WHERE site_id = ${SITE} AND completed_at IS NOT NULL`, new Map());
  const [extent] = await ch.owner.select<{ first: string }>(
    `SELECT formatDateTime(min(first_event_at), '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS first FROM site_extents WHERE site_id = ${SITE}`,
    new Map(),
  );
  site = siteHandle(SITE, "Asia/Taipei", "TWD", {
    history: { firstEventAt: new Date(extent!.first.replace(/(\.\d{3})\d*Z$/, "$1Z")), retentionDays: 1125 },
    rollups: { ready: true, gen: 1, build: Number(built!.build), timezone: "Asia/Taipei" },
  });
  const analytics = analyticsClickHouse(roleCredentials(ch, "tallyo_analytics"));
  deps = {
    clickhouse: { run: (query, options) => analytics.run(query, { ...options, cacheSeconds: 0 }) },
    goals: async (_, ids) => ids.flatMap((id) => (GOALS.get(id) ? [GOALS.get(id)!] : [])),
    now: () => NOW,
  };
}, 120_000);

function comparable(result: QueryResult) {
  const round = (value: unknown): unknown =>
    typeof value === "number" ? Math.round(value * 1e6) / 1e6 : Array.isArray(value) ? value.map(round) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, round(v)])) : value;
  const { meta, ...rest } = result as QueryResult & { meta: { direct?: unknown } };
  return round({ ...rest, direct: meta.direct ?? null });
}

const CONVERSIONS = ["visitors", "orders", "revenue", "paying_visitors", "revenue_rate", "revenue_per_visitor"] as const;

function cases(): readonly ReportDefinitionInput[] {
  const random = prng(5);
  const ranges = [{ preset: "all_time" }, { from: "2026-07-01", to: "2026-10-31" }, { from: "2026-08-20", to: "2026-11-04" }] as const;
  const out: ReportDefinitionInput[] = [];
  for (let i = 0; i < 36; i++) {
    const range = random.pick(ranges);
    const attribution = random.pick(["last_non_direct", "converting_session"] as const);
    const kind = random.int(4);
    if (kind === 0) {
      out.push({ range, attribution, report: { kind: "trend", interval: random.pick(["day", "week", "month"] as const), metrics: [...CONVERSIONS, { goal: SIGNUP, measure: "conversions" }, { goal: SIGNUP, measure: "rate" }] } });
    } else if (kind === 1) {
      const dimension = random.pick(["channel", "country", "campaign"] as const);
      const values = dimension === "channel" ? [random.pick(CHANNELS).channel] : dimension === "country" ? ["TW"] : ["brand", ""];
      out.push({ range, attribution, filters: [{ dimension, op: random.pick(["is", "is_not"] as const), values }], report: { kind: "trend", interval: "month", metrics: [...CONVERSIONS] } });
    } else {
      const dimension = random.pick(["channel", "country", "city", "referrer", "campaign", "landing_page"] as const);
      out.push({ range, attribution, report: { kind: "ranking", dimension, metrics: [...CONVERSIONS], sort: random.pick(["revenue", "orders", "visitors"] as const), limit: 3 + random.int(6) } });
    }
  }
  const PRICING_PAGE = { match: { kind: "pageview", path: "/pricing*" } } as const;
  out.push({ range: { preset: "all_time" }, report: { kind: "funnel", steps: [PRICING_PAGE, { goal: SIGNUP }, { goal: PURCHASE }], breakdown: "channel" } });
  out.push({ range: { preset: "all_time" }, attribution: "converting_session", report: { kind: "funnel", steps: [{ goal: SIGNUP }, { goal: PURCHASE }], breakdown: "campaign" } });
  out.push({ range: { from: "2026-07-01", to: "2026-10-31" }, filters: [{ dimension: "channel", op: "is", values: ["Email", "Direct"] }], report: { kind: "funnel", steps: [PRICING_PAGE, { goal: PURCHASE }] } });
  out.push({ range: { preset: "all_time" }, filters: [{ dimension: "page", op: "contains", values: ["pricing"] }, { dimension: "channel", op: "is", values: ["Email"] }], report: { kind: "trend", interval: "month", metrics: [...CONVERSIONS, { goal: SIGNUP, measure: "rate" }] } });
  out.push({ range: { preset: "all_time" }, report: { kind: "ranking", dimension: "channel", metrics: [...CONVERSIONS, { goal: PRO, measure: "conversions" }], limit: 6 } });
  out.push({ range: { preset: "all_time" }, report: { kind: "trend", interval: "month", metrics: [...CONVERSIONS, { goal: PRO, measure: "conversions" }] } });
  const goals = [{ goal: SIGNUP, measure: "conversions" }, { goal: PURCHASE, measure: "conversions" }, { goal: PURCHASE, measure: "rate" }] as const;
  for (const dimension of ["channel", "country", "campaign"] as const) {
    out.push({ range: { preset: "all_time" }, report: { kind: "ranking", dimension, metrics: [...CONVERSIONS, ...goals], sort: "orders", limit: 6 } });
  }
  out.push({ range: { from: "2026-07-01", to: "2026-10-31" }, attribution: "converting_session", report: { kind: "ranking", dimension: "channel", metrics: [...CONVERSIONS, ...goals], limit: 6 } });
  out.push({ range: { preset: "all_time" }, filters: [{ dimension: "channel", op: "is", values: ["Email", "Paid Search"] }], report: { kind: "ranking", dimension: "country", metrics: [...CONVERSIONS, ...goals], limit: 6 } });
  out.push({ range: { preset: "all_time" }, attribution: "converting_session", filters: [{ dimension: "country", op: "is_not", values: ["TW"] }], report: { kind: "ranking", dimension: "campaign", metrics: [...CONVERSIONS], limit: 6 } });
  out.push({ range: { preset: "all_time" }, filters: [{ dimension: "channel", op: "is", values: ["Email"] }], report: { kind: "trend", interval: "month", metrics: [...CONVERSIONS, ...goals] } });
  out.push({ range: { preset: "all_time" }, report: { kind: "trend", interval: "week", metrics: [...CONVERSIONS, ...goals] } });
  return out;
}

const CASES = cases();

async function compareAll(): Promise<number> {
  const data = await referenceData(ch.owner, { chId: SITE, timezone: "Asia/Taipei", currency: "TWD" }, GOALS, FX);
  let fromRollups = 0;
  for (const input of CASES) {
    const definition = reportDefinitionSchema.parse(input);
    const resolved = resolveQuery(site, definition, GOALS, NOW);
    if (resolved.report.kind !== "funnel" && planConversions(resolved).source === "rollups") fromRollups++;
    const actual = await runQuery(deps, site, definition);
    expect(comparable(actual), JSON.stringify(input)).toEqual(comparable(evaluateReference(data, definition, NOW)));
  }
  return fromRollups;
}

async function built(tier: "day" | "month"): Promise<number> {
  const [row] = await ch.owner.select<{ n: string }>(`SELECT count() AS n FROM conversion_rollup_days FINAL WHERE site_id = ${SITE} AND tier = '${tier}'`, new Map());
  return Number(row!.n);
}

test("stored credit uses the reports' last non-direct lookback", () => {
  expect(LOOKBACK_MS).toBe(LAST_NON_DIRECT_LOOKBACK_DAYS * 86_400_000);
});

describe("long-range conversions from conversion rollups equal the oracle", { timeout: 300_000 }, () => {
  test("long-range funnels credit their first step from the stored touches", () => {
    const funnels = CASES.filter((input) => input.report.kind === "funnel").map((input) => resolveQuery(site, reportDefinitionSchema.parse(input), GOALS, NOW));
    expect(funnels.map((resolved) => planFunnel(resolved as never).credit)).toEqual(["stamped", "stamped", "stamped"]);
  });

  test("rankings and filtered trends with event-name goals, and rankings on a pair filter, plan onto rollups", () => {
    const tail = CASES.slice(-8).map((input) => planConversions(resolveQuery(site, reportDefinitionSchema.parse(input), GOALS, NOW)));
    expect(tail.map((plan) => plan.source)).toEqual(Array(8).fill("rollups"));
    expect(tail.map((plan) => (plan.source === "rollups" ? plan.fdim : null)).filter(Boolean)).toEqual(["channel", "country"]);
  });

  test("before any day is built, every day computed on the fly", async () => {
    expect(await built("day")).toBe(0);
    expect(await compareAll()).toBeGreaterThan(CASES.length * 0.5);
  });

  test("once the builder closed every day, with merges still pending", async () => {
    await buildConversionRollups(pipeline, NOW);
    expect(await built("day")).toBeGreaterThan(100);
    expect(await built("month")).toBe(3);
    await compareAll();
  });

  test("after late conversion rows and a late earlier order row land in built days", async () => {
    const late = new Seed(SITE);
    late.serverEvent("anon-5-0", "2026-08-03T10:00:00Z", { name: "purchase", revenue: { orderId: "LATE-1", amount: 700, currency: "USD" } });
    late.serverEvent("anon-6-0", "2026-09-10T10:00:00Z", { name: "purchase", revenue: { orderId: "LATE-1", amount: 700, currency: "USD" } });
    late.visit({ who: "anon-9-0", at: "2026-08-15T10:00:00Z", channel: "Email", events: [{ name: "signup" }, { name: "purchase", revenue: { orderId: "R3", amount: 50, currency: "TWD" } }] });
    late.serverEvent("anon-8-0", "2026-09-01T10:00:00Z", { name: "purchase", revenue: { orderId: "MULTI", amount: 300, currency: "TWD" } });
    await late.write(pipeline);
    await buildConversionRollups(pipeline, NOW, new Date(0));
    await compareAll();
    await buildConversionRollups(pipeline, NOW);
    await compareAll();
  });

  test("after the squash folds the merges and marks their days, and the builder rebuilds them", async () => {
    await squash(pipeline, new Date(Date.now() + 60 * 60_000));
    await compareAll();
    await buildConversionRollups(pipeline, new Date(Date.now() + 2 * 60 * 60_000));
    expect(await compareAll()).toBeGreaterThan(CASES.length * 0.5);
  });

  test("on built days, an order's earlier row landing late re-keys the day of its next row once the builder marks it", async () => {
    const [covered] = await ch.owner.select<{ n: string }>(`SELECT count() AS n FROM conversion_rollup_days FINAL WHERE site_id = ${SITE}`, new Map());
    expect(Number(covered!.n)).toBeGreaterThan(100);
    const earlier = new Seed(SITE);
    earlier.serverEvent("anon-8-0", "2026-08-25T10:00:00Z", { name: "purchase", revenue: { orderId: "MULTI", amount: 300, currency: "TWD" } });
    await earlier.write(pipeline);
    await buildConversionRollups(pipeline, new Date(Date.now() + 3 * 60 * 60_000), new Date(0));
    await compareAll();
    await buildConversionRollups(pipeline, new Date(Date.now() + 3 * 60 * 60_000));
    await compareAll();
  });
});
