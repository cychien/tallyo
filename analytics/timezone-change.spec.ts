import { beforeAll, describe, expect, test } from "vitest";

import type { ClickHouseHttp } from "../clickhouse/index.js";
import { calendarRows } from "../edge/index.js";
import { referenceData, Seed, siteHandle, writeFxRates } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import { FX, GOALS, generate, prng, SIGNUP } from "../test/random-site.js";
import type { SiteHandle } from "../tenancy/index.js";
import { CHUNK_LEASE_MS, PRUNE_AFTER_MS, pruneGenerations, rebuildRollups } from "../workers/pipeline/calendar.js";
import { buildConversionRollups } from "../workers/pipeline/conversions.js";
import { analyticsClickHouse } from "./clickhouse.js";
import { type AnalyticsDeps, prepareQuery, runQuery } from "./engine.js";
import { type QueryResult, type ReportDefinitionInput, reportDefinitionSchema } from "./model.js";
import { planConversions, planVisits } from "./plan.js";
import { evaluateReference } from "./reference.js";
import { resolveQuery } from "./resolve.js";

const SITE = 47;
const NOW = new Date("2026-11-05T04:00:00Z");
const LATER = Date.now() + 10 * 60_000;

let ch: TestClickHouse;
let pipeline: ClickHouseHttp;
let deps: AnalyticsDeps;
let firstEventAt: Date;

beforeAll(async () => {
  ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, FX);
  await ch.owner.insert("site_calendars", calendarRows(SITE, { timezone: "Asia/Taipei", gen: 1 }, new Date(Date.now() - 60 * 60_000)));
  await ch.owner.command("SYSTEM RELOAD DICTIONARY site_calendar_dict");
  await ch.owner.insert("site_policies", [{ site_id: SITE, org_id: "org_tz", retention_days: 1125, period_start: "2026-10-01 00:00:00", version: "1", timezone: "Asia/Taipei" }]);
  const seed = new Seed(SITE);
  generate(seed, prng(20261105));
  await seed.write(pipeline);
  const [extent] = await ch.owner.select<{ first: string }>(
    `SELECT formatDateTime(min(first_event_at), '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS first FROM site_extents WHERE site_id = ${SITE}`,
    new Map(),
  );
  firstEventAt = new Date(extent!.first.replace(/(\.\d{3})\d*Z$/, "$1Z"));
  const analytics = analyticsClickHouse(roleCredentials(ch, "tallyo_analytics"));
  deps = {
    clickhouse: { run: (query, options) => analytics.run(query, { ...options, cacheSeconds: 0 }) },
    goals: async (_, ids) => ids.flatMap((id) => (GOALS.get(id) ? [GOALS.get(id)!] : [])),
    now: () => NOW,
  };
}, 120_000);

function handle(timezone: string, rollups?: { readonly gen: number; readonly build: number }): SiteHandle {
  return siteHandle(SITE, timezone, "TWD", {
    history: { firstEventAt, retentionDays: 1125 },
    rollups: rollups ? { ready: true, ...rollups, timezone } : { ready: false },
  });
}

async function trusted(gen: number): Promise<number> {
  const [row] = await ch.owner.select<{ build: number }>(
    `SELECT min(build) AS build FROM rollup_builds FINAL WHERE site_id = ${SITE} AND gen = ${gen} AND completed_at IS NOT NULL`,
    new Map(),
  );
  return Number(row!.build);
}

const CONVERSIONS = ["visitors", "sessions", "pageviews", "bounce_rate", "orders", "revenue", "paying_visitors"] as const;
const CASES: readonly ReportDefinitionInput[] = [
  { range: { preset: "all_time" }, report: { kind: "trend", interval: "month", metrics: [...CONVERSIONS, { goal: SIGNUP, measure: "conversions" }] } },
  { range: { preset: "all_time" }, report: { kind: "trend", interval: "day", metrics: [...CONVERSIONS] } },
  { range: { from: "2026-07-01", to: "2026-10-31" }, report: { kind: "ranking", dimension: "channel", metrics: [...CONVERSIONS, { goal: SIGNUP, measure: "conversions" }], limit: 8 } },
  { range: { preset: "all_time" }, filters: [{ dimension: "country", op: "is", values: ["TW"] }], report: { kind: "trend", interval: "week", metrics: [...CONVERSIONS] } },
];

function comparable(result: QueryResult) {
  const round = (value: unknown): unknown =>
    typeof value === "number" ? Math.round(value * 1e6) / 1e6 : Array.isArray(value) ? value.map(round) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, round(v)])) : value;
  const { meta, ...rest } = result as QueryResult & { meta: { direct?: unknown } };
  return round({ ...rest, direct: meta.direct ?? null });
}

/** Windows short enough to read rows, in whichever calendar the site has at the time. */
const RECENT: readonly ReportDefinitionInput[] = [
  { range: { from: "2026-09-01", to: "2026-11-04" }, report: { kind: "trend", interval: "day", metrics: ["visitors", "sessions", "bounce_rate"] } },
  { range: { from: "2026-09-01", to: "2026-11-04" }, report: { kind: "ranking", dimension: "channel", metrics: ["visitors", "sessions", "bounce_rate"], limit: 8 } },
  { range: { from: "2026-09-01", to: "2026-11-04" }, report: { kind: "ranking", dimension: "page", metrics: ["visitors", "bounce_rate"], limit: 8 } },
];

async function recentAreExact(site: SiteHandle): Promise<void> {
  const data = await referenceData(ch.owner, { chId: SITE, timezone: site.timezone, currency: "TWD" }, GOALS, FX);
  for (const input of RECENT) {
    const definition = reportDefinitionSchema.parse(input);
    expect(comparable(await runQuery(deps, site, definition)), JSON.stringify(input)).toEqual(comparable(evaluateReference(data, definition, NOW)));
  }
}

/** Every case equals the oracle in `timezone`; returns how many read visit rollups. */
async function compareAll(site: SiteHandle): Promise<number> {
  const data = await referenceData(ch.owner, { chId: SITE, timezone: site.timezone, currency: "TWD" }, GOALS, FX);
  let fromRollups = 0;
  for (const input of CASES) {
    const definition = reportDefinitionSchema.parse(input);
    const resolved = resolveQuery(site, definition, GOALS, NOW);
    if (resolved.report.kind !== "funnel" && planVisits({ ...resolved, report: resolved.report } as never).source === "rollups") fromRollups++;
    expect(comparable(await runQuery(deps, site, definition)), JSON.stringify(input)).toEqual(comparable(evaluateReference(data, definition, NOW)));
  }
  return fromRollups;
}

async function rowsOf(table: string, gen: number): Promise<number> {
  const [row] = await ch.owner.select<{ n: string }>(`SELECT count() AS n FROM ${table} WHERE site_id = ${SITE} AND tz_gen = ${gen}`, new Map());
  return Number(row!.n);
}

describe("AT7: after a timezone change every report is exact at once, and back on rollups after the rebuild", { timeout: 600_000 }, () => {
  test("before the change, the site reads rollups at gen 1 and is exact", async () => {
    await rebuildRollups(pipeline, new Date(LATER));
    await buildConversionRollups(pipeline, NOW);
    expect(await compareAll(handle("Asia/Taipei", { gen: 1, build: await trusted(1) }))).toBe(CASES.length);
    await recentAreExact(handle("Asia/Taipei", { gen: 1, build: await trusted(1) }));
  });

  test("a build whose chunk a run left started is skipped while it may be running, then abandoned for a new one", async () => {
    await ch.owner.insert("site_calendars", calendarRows(SITE, { timezone: "America/New_York", gen: 2 }, new Date(Date.now() - 60 * 60_000)));
    await ch.owner.command("SYSTEM RELOAD DICTIONARY site_calendar_dict");
    const stuck = 77;
    const at = (ms: number) => new Date(Date.now() - ms).toISOString().replace("T", " ").replace("Z", "");
    await ch.owner.insert("rollup_builds", [{ site_id: SITE, gen: 2, build: stuck, started_at: at(CHUNK_LEASE_MS / 2) }]);
    await ch.owner.insert("rollup_build_chunks", [{ site_id: SITE, gen: 2, build: stuck, chunk: "202607:2026-07-01", started_at: at(CHUNK_LEASE_MS / 2) }]);
    expect(await rebuildRollups(pipeline, new Date(LATER), new Date(0))).toEqual([]);
    const [chunks] = await ch.owner.select<{ n: string }>(`SELECT toString(count()) AS n FROM rollup_build_chunks FINAL WHERE site_id = ${SITE} AND gen = 2`, new Map());
    expect(chunks!.n).toBe("1");
    for (const table of ["rollup_build_chunks", "rollup_builds"]) await ch.owner.command(`DELETE FROM ${table} WHERE site_id = ${SITE} AND gen = 2`);
    await ch.owner.insert("rollup_builds", [{ site_id: SITE, gen: 2, build: stuck, started_at: at(CHUNK_LEASE_MS * 2) }]);
    await ch.owner.insert("rollup_build_chunks", [{ site_id: SITE, gen: 2, build: stuck, chunk: "202607:2026-07-01", started_at: at(CHUNK_LEASE_MS * 2) }]);
    await rebuildRollups(pipeline, new Date(LATER), new Date(0));
    const builds = await ch.owner.select<{ build: number }>(`SELECT build FROM rollup_builds FINAL WHERE site_id = ${SITE} AND gen = 2 ORDER BY started_at`, new Map());
    expect(builds.map((row) => Number(row.build))).toEqual([stuck, expect.any(Number)]);
    expect(Number(builds[1]!.build)).not.toBe(stuck);
  });

  test("right after the change, with gen 2 not built, every report reads rows in the new timezone and is exact", async () => {
    const late = new Seed(SITE);
    late.visit({ who: "after-change", at: "2026-11-03T23:30:00Z", channel: "Email", events: [{ name: "signup" }, { name: "purchase", revenue: { orderId: "TZ-1", amount: 90, currency: "TWD" } }] });
    await late.write(pipeline);
    expect(await compareAll(handle("America/New_York"))).toBe(0);
    await recentAreExact(handle("America/New_York"));
  });

  test("the gen 2 build stops at each deadline and resumes under the same build id, one chunk per run, until done", async () => {
    const [resumed] = await ch.owner.select<{ build: number }>(
      `SELECT build FROM rollup_builds FINAL WHERE site_id = ${SITE} AND gen = 2 AND build != 77 AND completed_at IS NULL`,
      new Map(),
    );
    let runs = 0;
    while ((await rebuildRollups(pipeline, new Date(LATER), new Date(0))).length === 0) runs++;
    expect(runs).toBeGreaterThan(10);
    expect(await trusted(2)).toBe(Number(resumed!.build));
  });

  test("after the gen 2 build and conversion rebuild, reports read rollups again and stay exact; pruning drops gen 1", async () => {
    await buildConversionRollups(pipeline, NOW);
    const site = handle("America/New_York", { gen: 2, build: await trusted(2) });
    const resolved = resolveQuery(site, reportDefinitionSchema.parse(CASES[0]), GOALS, NOW);
    expect(planConversions(resolved).source).toBe("rollups");
    expect(await compareAll(site)).toBe(CASES.length);
    await recentAreExact(site);
    expect(await rowsOf("visit_rollups", 1)).toBeGreaterThan(0);
    await pruneGenerations(pipeline, new Date(Date.now() + PRUNE_AFTER_MS + 60_000));
    for (const table of ["visit_rollups", "credit_rollups", "conversion_rollup_days"]) expect(await rowsOf(table, 1), table).toBe(0);
    const builds = await ch.owner.select<{ gen: number; build: number }>(`SELECT gen, build FROM rollup_builds FINAL WHERE site_id = ${SITE}`, new Map());
    expect(builds.map((row) => [Number(row.gen), Number(row.build)])).toEqual([[2, site.rollups.ready ? site.rollups.build : -1]]);
    expect(await compareAll(site)).toBe(CASES.length);
    await recentAreExact(site);
  });

  test("a report's snapshot key changes with the calendar generation and the build", async () => {
    const definition = reportDefinitionSchema.parse(CASES[0]);
    const keys = await Promise.all(
      [handle("America/New_York", { gen: 2, build: 5 }), handle("America/New_York", { gen: 2, build: 6 }), handle("America/New_York", { gen: 3, build: 5 })].map(
        async (site) => (await prepareQuery(deps, site, definition)).key,
      ),
    );
    expect(new Set(keys).size).toBe(3);
  });
});
