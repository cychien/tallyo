import { beforeAll, describe, expect, test } from "vitest";

import type { ClickHouseHttp } from "../clickhouse/index.js";
import { calendarRows } from "../edge/index.js";
import { excludePersons, Seed, siteHandle, writeFxRates } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import { FX, GOALS, generate, prng, SIGNUP } from "../test/random-site.js";
import type { SiteHandle } from "../tenancy/index.js";
import { rebuildRollups } from "../workers/pipeline/calendar.js";
import { buildConversionRollups } from "../workers/pipeline/conversions.js";
import { applyExclusions } from "../workers/pipeline/exclusions.js";
import { squash } from "../workers/pipeline/squash.js";
import { analyticsClickHouse } from "./clickhouse.js";
import { type AnalyticsDeps, runQuery } from "./engine.js";
import { type QueryResult, type ReportDefinitionInput, reportDefinitionSchema } from "./model.js";
import { planVisits } from "./plan.js";
import { resolveQuery } from "./resolve.js";

/**
 * An excluded visitor on a site whose long-range reports read rollups: the rollups still count
 * them, and every report answers as a site that never saw them, as the oracle `WITHOUT` does,
 * over a real ClickHouse as the analytics user.
 */
const WITH = 93;
const WITHOUT = 94;
const NOW = new Date("2026-11-05T04:00:00Z");

let ch: TestClickHouse;
let pipeline: ClickHouseHttp;
let deps: AnalyticsDeps;
let excluded: string;
let ready: { readonly with: SiteHandle; readonly without: SiteHandle };

/** A staff member on two devices merged by signing in, browsing for months, signing up and buying twice. */
function staff(seed: Seed): void {
  seed.visit({ who: "staff-laptop", at: "2026-07-04T02:00:00Z", channel: "Paid Search", referrer: "google.com", events: [{ path: "/" }, { path: "/pricing", after: 2 }, { name: "signup", after: 3 }] });
  seed.visit({
    who: "staff-laptop",
    at: "2026-08-11T09:00:00Z",
    channel: "Email",
    events: [{ path: "/blog/a" }, { path: "/checkout", after: 4 }, { name: "purchase", after: 6, properties: { plan: "pro" }, revenue: { orderId: "STAFF-1", amount: 3200, currency: "TWD" } }],
  });
  seed.identify("staff-laptop", "u_staff", "2026-08-11T09:07:00Z");
  seed.visit({ who: "staff-phone", at: "2026-09-21T13:00:00Z", channel: "Organic Social", referrer: "instagram.com", geo: { country: "JP", region: "JP-13", city: "Tokyo" }, events: [{ path: "/pricing/pro" }, { path: "/blog/b", after: 1 }] });
  seed.identify("staff-phone", "u_staff", "2026-09-21T13:05:00Z");
  seed.visit({
    who: "u_staff",
    anon: "staff-phone",
    at: "2026-10-30T06:00:00Z",
    events: [{ path: "/checkout" }, { name: "purchase", after: 2, properties: { plan: "basic" }, revenue: { orderId: "STAFF-2", amount: 90, currency: "USD" } }],
  });
}

async function readyHandle(site: number, excludedVisitors: number): Promise<SiteHandle> {
  const [built] = await ch.owner.select<{ build: number }>(`SELECT min(build) AS build FROM rollup_builds FINAL WHERE site_id = ${site} AND completed_at IS NOT NULL`, new Map());
  const [extent] = await ch.owner.select<{ first: string }>(
    `SELECT formatDateTime(min(first_event_at), '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS first FROM site_extents WHERE site_id = ${site}`,
    new Map(),
  );
  return siteHandle(site, "Asia/Taipei", "TWD", {
    history: { firstEventAt: new Date(extent!.first.replace(/(\.\d{3})\d*Z$/, "$1Z")), retentionDays: 1125 },
    rollups: { ready: true, gen: 1, build: Number(built!.build), timezone: "Asia/Taipei" },
    excludedVisitors,
  });
}

beforeAll(async () => {
  ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, FX);
  for (const site of [WITH, WITHOUT]) {
    await ch.owner.insert("site_calendars", calendarRows(site, { timezone: "Asia/Taipei", gen: 1 }, new Date(Date.now() - 60 * 60_000)));
    await ch.owner.insert("site_policies", [{ site_id: site, org_id: "org_excl", retention_days: 1125, period_start: "2026-10-01 00:00:00", version: "1", timezone: "Asia/Taipei" }]);
  }
  await ch.owner.command("SYSTEM RELOAD DICTIONARY site_calendar_dict");
  const withStaff = new Seed(WITH);
  generate(withStaff, prng(20261202));
  staff(withStaff);
  await withStaff.write(pipeline);
  const plain = new Seed(WITHOUT);
  generate(plain, prng(20261202));
  await plain.write(pipeline);
  await squash(pipeline, new Date(Date.now() + 60 * 60_000));
  await rebuildRollups(pipeline, new Date(Date.now() + 10 * 60_000));
  await buildConversionRollups(pipeline, NOW);
  const [person] = await ch.owner.select<{ id: string }>(`SELECT toString(any(person_id)) AS id FROM events_v2 WHERE site_id = ${WITH} AND distinct_id = 'u_staff'`, new Map());
  excluded = person!.id;
  await excludePersons(ch.owner, WITH, [excluded]);
  expect(await applyExclusions(pipeline, new Date())).toMatchObject({ applied: 1 });
  const analytics = analyticsClickHouse(roleCredentials(ch, "tallyo_analytics"));
  deps = {
    clickhouse: { run: (query, options) => analytics.run(query, { ...options, cacheSeconds: 0 }) },
    goals: async (_, ids) => ids.flatMap((id) => (GOALS.get(id) ? [GOALS.get(id)!] : [])),
    now: () => NOW,
  };
  ready = { with: await readyHandle(WITH, 1), without: await readyHandle(WITHOUT, 0) };
}, 180_000);

const VISITS: ["visitors", "sessions", "pageviews", "events", "bounce_rate"] = ["visitors", "sessions", "pageviews", "events", "bounce_rate"];
const MONEY = ["orders", "revenue", "paying_visitors", "revenue_rate", "revenue_per_visitor", { goal: SIGNUP, measure: "conversions" as const }] as const;
const LONG = [{ preset: "all_time" }, { from: "2026-06-01", to: "2026-11-04" }] as const;
const RANKED = ["channel", "referrer", "utm_source", "campaign", "landing_page", "country", "region", "city", "hostname"] as const;

const CASES: readonly ReportDefinitionInput[] = [
  ...LONG.map((range): ReportDefinitionInput => ({ range, report: { kind: "trend", interval: "month", metrics: [...VISITS, ...MONEY] } })),
  { range: LONG[0], report: { kind: "trend", interval: "week", metrics: [...VISITS] } },
  { range: LONG[1], report: { kind: "trend", interval: "day", metrics: [...VISITS, "revenue"] } },
  { range: LONG[0], filters: [{ dimension: "channel", op: "is", values: ["Email", "Paid Search"] }], report: { kind: "trend", interval: "month", metrics: [...VISITS] } },
  { range: LONG[1], filters: [{ dimension: "country", op: "is", values: ["JP"] }], report: { kind: "trend", interval: "month", metrics: [...VISITS] } },
  ...RANKED.map((dimension): ReportDefinitionInput => ({ range: LONG[0], report: { kind: "ranking", dimension, metrics: [...VISITS] } })),
  { range: LONG[0], report: { kind: "ranking", dimension: "channel", metrics: ["visitors", "revenue", "orders", { goal: SIGNUP, measure: "conversions" }] } },
  { range: LONG[1], attribution: "converting_session", report: { kind: "ranking", dimension: "landing_page", metrics: ["revenue", "visitors"], sort: "revenue" } },
  { range: LONG[0], report: { kind: "ranking", dimension: "page", metrics: ["pageviews", "visitors", "bounce_rate"], sort: "pageviews", limit: 3 } },
  { range: LONG[1], report: { kind: "ranking", dimension: "event", metrics: ["events", "visitors"], sort: "events", limit: 4 } },
  { range: LONG[0], filters: [{ dimension: "channel", op: "is", values: ["Paid Search"] }], report: { kind: "ranking", dimension: "page", metrics: ["visitors", "pageviews", "events"] } },
  { range: LONG[0], filters: [{ dimension: "country", op: "is", values: ["TW"] }], report: { kind: "ranking", dimension: "country", metrics: [...VISITS] } },
];

function comparable(result: QueryResult) {
  const round = (value: unknown): unknown =>
    typeof value === "number" ? Math.round(value * 1e6) / 1e6 : Array.isArray(value) ? value.map(round) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, round(v)])) : value;
  const { meta: _, ...rest } = result as QueryResult & { meta: unknown };
  return round(rest);
}

/** Every case on `actual` equals `expected`; answers how many of them read the visit rollups. */
async function compare(actual: SiteHandle, expected: SiteHandle): Promise<number> {
  let fromRollups = 0;
  for (const input of CASES) {
    const definition = reportDefinitionSchema.parse(input);
    const resolved = resolveQuery(actual, definition, GOALS, NOW);
    if (resolved.report.kind !== "funnel" && planVisits(resolved).source === "rollups") fromRollups++;
    expect(comparable(await runQuery(deps, actual, definition)), JSON.stringify(input)).toEqual(comparable(await runQuery(deps, expected, definition)));
  }
  return fromRollups;
}

describe("an excluded visitor on a site that reads rollups", { timeout: 240_000 }, () => {
  test("leaves every long-range report while their conversion days wait to be rebuilt", async () => {
    const [dirty] = await ch.owner.select<{ n: string }>(`SELECT count() AS n FROM conversion_rollup_dirty WHERE site_id = ${WITH} AND reason = 'exclusion'`, new Map());
    expect(Number(dirty!.n)).toBeGreaterThan(0);
    expect(await compare(ready.with, ready.without)).toBeGreaterThan(CASES.length * 0.6);
  });

  test("and once those days are rebuilt without them", async () => {
    await buildConversionRollups(pipeline, NOW);
    await compare(ready.with, ready.without);
  });

  test("and when a device of theirs merges in after the exclusion, before the squash and after it", async () => {
    const tablet = new Seed(WITH);
    tablet.visit({ who: "staff-tablet", at: "2026-08-02T05:00:00Z", channel: "Referral", referrer: "dcard.tw", events: [{ path: "/blog/a" }, { path: "/pricing", after: 1 }, { name: "signup", after: 2 }] });
    await tablet.write(pipeline);
    const signIn = new Seed(WITH);
    signIn.identify("staff-tablet", "u_staff", "2026-11-04T08:00:00Z");
    await signIn.write(pipeline);
    expect(await applyExclusions(pipeline, new Date())).toMatchObject({ applied: 0, merging: 1 });
    await compare(ready.with, ready.without);
    await squash(pipeline, new Date(Date.now() + 60 * 60_000));
    await buildConversionRollups(pipeline, NOW);
    await compare(ready.with, ready.without);
  });

  test("and comes back whole when restored", async () => {
    await excludePersons(ch.owner, WITH, [excluded], { excluded: false });
    expect(await applyExclusions(pipeline, new Date())).toMatchObject({ applied: 1 });
    const fromRows = siteHandle(WITH, "Asia/Taipei", "TWD", { history: ready.with.history });
    await compare(await readyHandle(WITH, 0), fromRows);
    await buildConversionRollups(pipeline, NOW);
    await compare(await readyHandle(WITH, 0), fromRows);
  });
});
