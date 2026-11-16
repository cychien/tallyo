import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeAll, describe, expect, test } from "vitest";

import type { ClickHouseHttp } from "../clickhouse/index.js";
import { calendarRows } from "../edge/index.js";
import { referenceData, Seed, siteHandle, writeFxRates } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import { CHANNELS, FX, GOALS, generate, PAGES, prng } from "../test/random-site.js";
import type { SiteHandle } from "../tenancy/index.js";
import { rebuildRollups } from "../workers/pipeline/calendar.js";
import { DAILY_SLICES, PAIR_FILTERS, PAIRED_SLICES, VISIT_SLICES, visitRollupSelect } from "../workers/pipeline/rollups.js";
import { squash } from "../workers/pipeline/squash.js";
import { CONTINUED_SLICE, DIMENSIONS, type DimensionName, ROLLUP_DIMENSIONS, ROLLUP_PAIRS, type RollupDimension } from "./catalog.js";
import { analyticsClickHouse } from "./clickhouse.js";
import { type AnalyticsDeps, runQuery } from "./engine.js";
import { type QueryResult, type ReportDefinitionInput, reportDefinitionSchema } from "./model.js";
import { planVisits } from "./plan.js";
import { evaluateReference } from "./reference.js";
import { resolveQuery } from "./resolve.js";

const SITE = 45;
const NOW = new Date("2026-11-05T04:00:00Z");
const MIGRATION = readFileSync(join(import.meta.dirname, "../clickhouse/migrations/0020_bounce.sql"), "utf8");

describe("the rollup catalog, the view and the jobs' rollup select agree", () => {
  test("every slice, its daily policy and the pair filters", () => {
    expect([...Object.keys(ROLLUP_DIMENSIONS), CONTINUED_SLICE].sort()).toEqual(VISIT_SLICES.map(([name]) => name).sort());
    expect([...Object.entries(ROLLUP_DIMENSIONS).filter(([, slice]) => slice.daily).map(([name]) => name), CONTINUED_SLICE].sort()).toEqual([...DAILY_SLICES].sort());
    expect([...ROLLUP_PAIRS]).toEqual(PAIR_FILTERS.map(([name]) => name));
    expect(Object.entries(ROLLUP_DIMENSIONS).filter(([, slice]) => slice.paired).map(([name]) => name).sort()).toEqual([...PAIRED_SLICES].sort());
    expect(MIGRATION).toContain(`has([${PAIRED_SLICES.map((name) => `'${name}'`).join(", ")}], slice.1) AND slice.1 != p.1`);
    for (const [name, value, carries] of VISIT_SLICES) expect(MIGRATION).toContain(`('${name}', ${value}, toUInt8(${carries}))`);
    expect(MIGRATION).toContain(`has([${DAILY_SLICES.map((name) => `'${name}'`).join(", ")}], slice.1)`);
    expect(MIGRATION).toContain(`[('', '')${PAIR_FILTERS.map(([name, value]) => `, ('${name}', ${value})`).join("")}]`);
    for (const [name] of VISIT_SLICES) {
      if (name === "total" || name === CONTINUED_SLICE) continue;
      const fine = ROLLUP_DIMENSIONS[name satisfies RollupDimension].fine;
      expect(fine).toBe(DIMENSIONS[name as DimensionName].level === "session" || "firstTouch" in DIMENSIONS[name as DimensionName] ? "session_hours" : "events");
    }
  });
});

let ch: TestClickHouse;
let pipeline: ClickHouseHttp;
let deps: AnalyticsDeps;
let site: SiteHandle;

async function readySite(): Promise<SiteHandle> {
  const builds = await rebuildRollups(pipeline, new Date(Date.now() + 10 * 60_000));
  const [built] = await ch.owner.select<{ build: number }>(`SELECT min(build) AS build FROM rollup_builds FINAL WHERE site_id = ${SITE} AND completed_at IS NOT NULL`, new Map());
  expect(builds.length + Number(built!.build)).toBeGreaterThan(0);
  const [extent] = await ch.owner.select<{ first: string }>(
    `SELECT formatDateTime(min(first_event_at), '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS first FROM site_extents WHERE site_id = ${SITE}`,
    new Map(),
  );
  return siteHandle(SITE, "Asia/Taipei", "TWD", {
    history: { firstEventAt: new Date(extent!.first.replace(/(\.\d{3})\d*Z$/, "$1Z")), retentionDays: 1125 },
    rollups: { ready: true, gen: 1, build: Number(built!.build), timezone: "Asia/Taipei" },
  });
}

beforeAll(async () => {
  ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, FX);
  await ch.owner.insert("site_calendars", calendarRows(SITE, { timezone: "Asia/Taipei", gen: 1 }, new Date(Date.now() - 60 * 60_000)));
  await ch.owner.command("SYSTEM RELOAD DICTIONARY site_calendar_dict");
  const seed = new Seed(SITE);
  generate(seed, prng(20261102));
  await seed.write(pipeline);
  const merges = new Seed(SITE);
  for (const person of [1, 2, 5, 8, 13]) merges.identify(`anon-${person}-0`, `late-user-${person % 2}`, "2026-11-01T10:00:00Z");
  await merges.write(pipeline);
  const analytics = analyticsClickHouse(roleCredentials(ch, "tallyo_analytics"));
  deps = {
    clickhouse: { run: (query, options) => analytics.run(query, { ...options, cacheSeconds: 0 }) },
    goals: async (_, ids) => ids.flatMap((id) => (GOALS.get(id) ? [GOALS.get(id)!] : [])),
    now: () => NOW,
  };
  site = await readySite();
}, 120_000);

test("a build of rows writes the rollup rows the view wrote for them", async () => {
  const of = (build: number) =>
    ch.owner.select<Record<string, unknown>>(
      `SELECT fdim, fvalue, dim, value, toString(tier) AS tier, toString(bucket) AS bucket, sum(pageviews) AS pageviews, sum(rows) AS rows,
         arraySort(bitmapToArray(groupBitmapMergeState(visitors))) AS visitors, arraySort(bitmapToArray(groupBitmapMergeState(sessions))) AS sessions
       FROM (${build === 0 ? `SELECT * FROM visit_rollups WHERE site_id = ${SITE} AND build = 0` : visitRollupSelect({ build, fold: false, where: `site_id = ${SITE}` })})
       GROUP BY fdim, fvalue, dim, value, tier, bucket ORDER BY fdim, fvalue, dim, value, tier, bucket`,
      new Map(),
    );
  const view = await of(0);
  expect(view.length).toBeGreaterThan(1000);
  expect(await of(7)).toEqual(view);
});

function comparable(result: QueryResult) {
  const round = (value: unknown): unknown =>
    typeof value === "number" ? Math.round(value * 1e6) / 1e6 : Array.isArray(value) ? value.map(round) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, round(v)])) : value;
  const { meta, ...rest } = result as QueryResult & { meta: { direct?: unknown } };
  return round({ ...rest, direct: meta.direct ?? null });
}

const VALUES: Partial<Record<DimensionName, readonly string[]>> = {
  channel: CHANNELS.map((entry) => entry.channel),
  referrer: ["google.com", "line.me", ""],
  source: ["google.com · Paid Search", "Direct", "Email"],
  campaign: ["brand", "autumn", ""],
  landing_page: PAGES,
  country: ["TW", "JP", ""],
  region: ["TW-TPE", "TW-KHH"],
  city: ["Taipei", "Tokyo"],
};

function cases(): readonly ReportDefinitionInput[] {
  const random = prng(11);
  const ranges = [{ preset: "all_time" }, { from: "2026-07-01", to: "2026-10-31" }, { from: "2026-07-20", to: "2026-11-04" }] as const;
  const filterOn = (dimension: DimensionName) => {
    const values = VALUES[dimension]!;
    const op = random.pick(["is", "is", "is_not", "contains"] as const);
    const value = random.pick(values);
    return { dimension, op, values: op === "contains" ? [value.slice(1, 4) || "a"] : [value, ...(random.chance(0.3) ? [random.pick(values)] : [])] };
  };
  const visitMetrics = ["visitors", "sessions", "pageviews", "events", "bounce_rate"] as const;
  const out: ReportDefinitionInput[] = [];
  for (let i = 0; i < 48; i++) {
    const range = random.pick(ranges);
    const filterDimension = random.chance(0.35) ? undefined : random.pick(Object.keys(VALUES) as DimensionName[]);
    if (random.chance(0.4)) {
      const daily = filterDimension === undefined || filterDimension === "channel" || filterDimension === "country";
      out.push({
        range,
        filters: filterDimension ? [filterOn(filterDimension)] : [],
        report: { kind: "trend", interval: daily && random.chance(0.4) ? random.pick(["day", "week"] as const) : "month", metrics: [...visitMetrics, ...(random.chance(0.3) ? (["revenue"] as const) : [])] },
      });
    } else {
      const dimension = random.pick(Object.keys(DIMENSIONS) as DimensionName[]);
      const own = random.chance(0.3) && VALUES[dimension] ? dimension : undefined;
      const pair = !own && random.chance(0.4) ? random.pick(ROLLUP_PAIRS.filter((name) => name !== dimension)) : undefined;
      const filters = own ? [filterOn(own)] : pair ? [filterOn(pair)] : [];
      const metrics = pair ? (["visitors", "pageviews", "events"] as const) : visitMetrics;
      out.push({
        range,
        filters,
        attribution: random.pick(["last_non_direct", "converting_session"] as const),
        report: { kind: "ranking", dimension, metrics: [...metrics], sort: random.pick(metrics), order: random.pick(["desc", "asc"] as const), limit: 3 + random.int(8) },
      });
    }
  }
  out.push(
    { range: { preset: "all_time" }, report: { kind: "ranking", dimension: "source", metrics: [...visitMetrics], sort: "events", limit: 5 } },
    { range: { preset: "all_time" }, filters: [{ dimension: "source", op: "is", values: ["google.com · Paid Search"] }], report: { kind: "trend", interval: "month", metrics: [...visitMetrics] } },
    { range: { from: "2026-07-20", to: "2026-11-04" }, report: { kind: "ranking", dimension: "page", metrics: ["events", "visitors"], sort: "events", limit: 3 } },
    { range: { preset: "all_time" }, report: { kind: "ranking", dimension: "page", metrics: ["pageviews", "bounce_rate"], sort: "pageviews", limit: 3 } },
    { range: { from: "2026-07-20", to: "2026-11-04" }, report: { kind: "ranking", dimension: "referrer", metrics: ["visitors", "bounce_rate"], sort: "bounce_rate", order: "asc", limit: 4 } },
    { range: { preset: "all_time" }, attribution: "converting_session", report: { kind: "ranking", dimension: "page", metrics: ["revenue", "visitors", "pageviews"], sort: "revenue", limit: 2 } },
    { range: { from: "2026-07-20", to: "2026-11-04" }, filters: [{ dimension: "country", op: "is", values: ["TW"] }], report: { kind: "trend", interval: "month", metrics: [...visitMetrics] } },
  );
  return out;
}

const CASES = cases();

async function compareAll(): Promise<number> {
  const data = await referenceData(ch.owner, { chId: SITE, timezone: "Asia/Taipei", currency: "TWD" }, GOALS, FX);
  let fromRollups = 0;
  for (const input of CASES) {
    const definition = reportDefinitionSchema.parse(input);
    const resolved = resolveQuery(site, definition, GOALS, NOW);
    if (resolved.report.kind !== "funnel" && planVisits(resolved).source === "rollups") fromRollups++;
    const actual = await runQuery(deps, site, definition);
    expect(comparable(actual), JSON.stringify(input)).toEqual(comparable(evaluateReference(data, definition, NOW)));
  }
  return fromRollups;
}

describe("long-range visit reports from rollups equal the oracle", { timeout: 180_000 }, () => {
  test("with identity merges still pending", async () => {
    const [pending] = await ch.owner.select<{ n: string }>(`SELECT count() AS n FROM person_overrides_pending WHERE site_id = ${SITE}`, new Map());
    expect(Number(pending!.n)).toBeGreaterThan(0);
    expect(await compareAll()).toBeGreaterThan(CASES.length * 0.6);
  });

  test("after the squash folds the merges and tombstones the absorbed numbers", async () => {
    const report = await squash(pipeline, new Date(Date.now() + 60 * 60_000));
    expect(report.merges).toBeGreaterThan(0);
    const [tombstones] = await ch.owner.select<{ n: string }>(
      `SELECT toString(bitmapCardinality(groupBitmapMergeState(numbers))) AS n FROM number_tombstones WHERE site_id = ${SITE}`,
      new Map(),
    );
    expect(Number(tombstones!.n)).toBeGreaterThan(0);
    await compareAll();
  });

  test("after a late visit lands in a month the rollups already hold", async () => {
    const late = new Seed(SITE);
    late.visit({ who: "anon-3-0", at: "2026-08-14T03:00:00Z", channel: "Email", geo: { country: "JP", region: "JP-13", city: "Tokyo" }, events: [{ path: "/pricing" }, { path: "/blog/a", geo: { country: "TW", region: "TW-TPE", city: "Taipei" } }] });
    const session = late.visit({ who: "anon-4-0", at: "2026-09-02T03:00:00Z", channel: "Paid Search", referrer: "google.com", geo: { country: "TW", region: "TW-KHH", city: "Kaohsiung" }, events: [{ path: "/" }, { path: "/pricing" }] });
    await late.write(pipeline);
    const moved = new Seed(SITE);
    moved.visit({ who: "anon-4-0", session, at: "2026-09-02T03:20:00Z", channel: "Paid Search", referrer: "google.com", landing: "/", geo: { country: "JP", region: "JP-13", city: "Tokyo" }, events: [{ path: "/blog/b" }] });
    await moved.write(pipeline);
    const [mixed] = await ch.owner.select<{ n: string }>(`SELECT count() AS n FROM geo_mixed_rows FINAL WHERE site_id = ${SITE} AND distinct_id_hash = cityHash64('anon-4-0') AND timestamp >= '2026-09-02 03:00:00' AND timestamp < '2026-09-02 04:00:00'`, new Map());
    expect(mixed).toEqual({ n: "3" });
    await compareAll();
  });
});
