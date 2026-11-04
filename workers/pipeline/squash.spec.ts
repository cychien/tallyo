import { beforeAll, expect, test } from "vitest";

import { analyticsClickHouse } from "../../analytics/clickhouse.js";
import { type AnalyticsDeps, runQuery } from "../../analytics/engine.js";
import { reportDefinitionSchema } from "../../analytics/model.js";
import { evaluateReference } from "../../analytics/reference.js";
import { type FxRate, referenceData, Seed, siteHandle, writeFxRates } from "../../test/analytics-seed.js";
import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../../test/clickhouse.js";
import type { ClickHouseHttp } from "../../clickhouse/index.js";
import { squash } from "./squash.js";

const EVENT_COPIES = ["session_entries", "session_hours", "conversion_events"] as const;

const SITE = 51;
const NOW = new Date("2026-10-31T04:00:00Z");
const FX: FxRate[] = [
  { day: "2026-01-01", currency: "USD", perUsd: 1 },
  { day: "2026-01-01", currency: "TWD", perUsd: 32 },
];

let ch: TestClickHouse;
let pipeline: ClickHouseHttp;
let deps: AnalyticsDeps;

beforeAll(async () => {
  ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, FX);
  const seed = new Seed(SITE);
  seed.visit({ who: "p-1", at: "2026-10-02T10:00:00+08:00", channel: "Paid Search", referrer: "google.com" });
  seed.visit({ who: "p-2", at: "2026-10-03T10:00:00+08:00", channel: "Email", events: [{ path: "/" }, { name: "purchase", emailKey: `em_${"c".repeat(64)}`, revenue: { orderId: "Q1", amount: 500, currency: "TWD" } }] });
  seed.visit({ who: "p-1", at: "2026-10-04T10:00:00+08:00", events: [{ path: "/" }, { name: "purchase", emailKey: `em_${"c".repeat(64)}`, revenue: { orderId: "Q2", amount: 700, currency: "TWD" } }] });
  seed.identify("p-2", "u-1", "2026-10-05T10:00:00+08:00");
  seed.visit({ who: "u-1", anon: "p-2", at: "2026-10-06T10:00:00+08:00", events: [{ name: "signup" }] });
  seed.visit({ who: "solo", at: "2026-09-20T10:00:00+08:00", channel: "Referral", referrer: "blog.example.org" });
  await seed.write(pipeline);
  const analytics = analyticsClickHouse(roleCredentials(ch, "tallyo_analytics"));
  // Uncached, or the answers after the squash would be the cached ones from before it.
  deps = { clickhouse: { run: (query, options) => analytics.run(query, { ...options, cacheSeconds: 0 }) }, goals: async () => [], now: () => NOW };
}, 60_000);

const definitions = [
  { range: { from: "2026-09-01", to: "2026-10-31" }, report: { kind: "trend", interval: "month", metrics: ["visitors", "sessions", "orders", "paying_visitors", "revenue"] } },
  { range: { from: "2026-09-01", to: "2026-10-31" }, attribution: "first_touch", report: { kind: "ranking", dimension: "channel", metrics: ["visitors", "revenue"] } },
  { range: { from: "2026-09-01", to: "2026-10-31" }, attribution: "last_non_direct", report: { kind: "ranking", dimension: "channel", metrics: ["visitors", "revenue"] } },
] as const;

async function answers() {
  const data = await referenceData(ch.owner, { chId: SITE, timezone: "Asia/Taipei", currency: "TWD" }, new Map(), FX);
  return Promise.all(
    definitions.map(async (input) => {
      const definition = reportDefinitionSchema.parse(input);
      const actual = await runQuery(deps, siteHandle(SITE), definition);
      const { meta: _, ...expected } = evaluateReference(data, definition, NOW) as unknown as { meta: unknown };
      const { meta: __, ...got } = actual as unknown as { meta: unknown };
      return { got, expected };
    }),
  );
}

test("squash folds pending merges into events, empties the pending table, and changes no report", async () => {
  const before = await answers();
  for (const { got, expected } of before) expect(got).toEqual(expected);
  const pendingBefore = await ch.owner.select<{ n: string }>(`SELECT count() AS n FROM person_overrides_pending WHERE site_id = ${SITE}`, new Map());
  expect(Number(pendingBefore[0]!.n)).toBeGreaterThan(0);

  const report = await squash(pipeline, new Date(Date.now() + 60 * 60_000));
  expect(report.merges).toBe(Number(pendingBefore[0]!.n));
  expect([...report.partitions].sort()).toEqual(["202610"]);

  const pendingAfter = await ch.owner.select<{ n: string }>(`SELECT count() AS n FROM person_overrides_pending WHERE site_id = ${SITE}`, new Map());
  expect(pendingAfter).toEqual([{ n: "0" }]);
  const stamped = await ch.owner.select<{ persons: string }>(
    `SELECT uniqExact(person_id) AS persons FROM events_v2 WHERE site_id = ${SITE} AND distinct_id != 'solo'`,
    new Map(),
  );
  expect(stamped).toEqual([{ persons: "1" }]);

  const after = await answers();
  expect(after).toEqual(before);
  expect(await squash(pipeline, new Date(Date.now() + 60 * 60_000))).toEqual({ merges: 0, partitions: [], restamped: 0 });
});

test("squash rewrites the copies of events like events: rows stamped before a merge end up on the merged person", async () => {
  const site = 71;
  const early = new Seed(site);
  early.visit({ who: "a-1", at: "2026-10-02T10:00:00+08:00", channel: "Email", events: [{ name: "signup" }] });
  early.visit({ who: "a-2", at: "2026-10-03T10:00:00+08:00", channel: "Paid Search", events: [{ name: "signup" }] });
  await early.write(pipeline);
  const merge = new Seed(site);
  merge.identify("a-1", "u-9", "2026-10-04T10:00:00+08:00");
  merge.identify("a-2", "u-9", "2026-10-05T10:00:00+08:00");
  await merge.write(pipeline);
  const stamped = (table: string) =>
    ch.owner.select<{ persons: string; merged: string }>(
      `SELECT uniqExact(person_id) AS persons, countIf(person_id = cityHash64('u-9')) AS merged FROM ${table} WHERE site_id = ${site}`,
      new Map(),
    );
  expect(await stamped("session_entries")).toEqual([{ persons: "2", merged: "0" }]);
  expect(await stamped("session_hours")).toEqual([{ persons: "2", merged: "0" }]);
  expect(await stamped("conversion_events")).toEqual([{ persons: "2", merged: "0" }]);

  const report = await squash(pipeline, new Date(Date.now() + 60 * 60_000));
  expect([...report.partitions].sort()).toEqual(["202610"]);
  expect(await stamped("events_v2")).toEqual([{ persons: "1", merged: "2" }]);
  expect(await stamped("session_entries")).toEqual([{ persons: "1", merged: "2" }]);
  expect(await stamped("session_hours")).toEqual([{ persons: "1", merged: "2" }]);
  expect(await stamped("conversion_events")).toEqual([{ persons: "1", merged: "2" }]);
});

test("overrides younger than the grace period stay pending", async () => {
  const seed = new Seed(SITE + 1);
  seed.visit({ who: "late", at: "2026-10-30T10:00:00+08:00" });
  seed.identify("late", "late-user", "2026-10-30T10:01:00+08:00");
  await seed.write(pipeline);
  const report = await squash(pipeline, new Date());
  expect(report).toMatchObject({ merges: 0, partitions: [] });
});

test("retention deletes a site's events past its policy, all of a deleted site's, and keeps sites with no policy", async () => {
  const { enforceRetention } = await import("./maintenance.js");
  const signup = [{ name: "signup" }];
  const seed = new Seed(61);
  seed.visit({ who: "old", at: "2026-01-10T10:00:00+08:00", events: signup });
  seed.visit({ who: "new", at: "2026-10-30T10:00:00+08:00", events: signup });
  const gone = new Seed(62);
  gone.visit({ who: "any", at: "2026-10-30T10:00:00+08:00", events: signup });
  const kept = new Seed(63);
  kept.visit({ who: "ancient", at: "2026-01-02T10:00:00+08:00", events: signup });
  for (const s of [seed, gone, kept]) await s.write(pipeline);
  await ch.owner.insert("site_policies", [
    { site_id: 61, org_id: "org_a", retention_days: 180, period_start: "2026-10-01 00:00:00", version: "1" },
    { site_id: 62, org_id: "org_b", retention_days: 0, period_start: "2026-10-01 00:00:00", version: "1" },
  ]);
  const report = await enforceRetention(pipeline, new Date("2026-11-01T00:00:00Z"), 1125);
  expect(report).toEqual({ sites: 2, partitions: [] });
  const left = await ch.owner.select<{ site_id: number; n: string }>(
    "SELECT site_id, count() AS n FROM events_v2 WHERE site_id IN (61, 62, 63) GROUP BY site_id ORDER BY site_id",
    new Map(),
  );
  expect(left).toEqual([
    { site_id: 61, n: "1" },
    { site_id: 63, n: "1" },
  ]);
  for (const table of EVENT_COPIES) {
    const copiesLeft = await ch.owner.select<{ site_id: number; n: string }>(
      `SELECT site_id, count() AS n FROM ${table} WHERE site_id IN (61, 62, 63) GROUP BY site_id ORDER BY site_id`,
      new Map(),
    );
    expect(copiesLeft).toEqual(left);
  }
});

test("retention cuts at a whole hour, so an hour of session_hours is kept or deleted with all its events", async () => {
  const { enforceRetention } = await import("./maintenance.js");
  const seed = new Seed(65);
  seed.visit({ who: "before", at: "2026-10-30T23:50:00Z" });
  seed.visit({ who: "astride", at: "2026-10-31T00:10:00Z", events: [{ path: "/" }, { path: "/a", after: 30 }] });
  await seed.write(pipeline);
  await ch.owner.insert("site_policies", [{ site_id: 65, org_id: "org_c", retention_days: 1, period_start: "2026-10-01 00:00:00", version: "1" }]);
  await enforceRetention(pipeline, new Date("2026-11-01T00:30:00Z"), 1125);
  expect(await ch.owner.select("SELECT distinct_id, count() AS n FROM events_v2 WHERE site_id = 65 GROUP BY distinct_id", new Map())).toEqual([{ distinct_id: "astride", n: "2" }]);
  expect(await ch.owner.select("SELECT toString(hour) AS hour, pageviews FROM session_hours WHERE site_id = 65", new Map())).toEqual([{ hour: "2026-10-31 00:00:00", pageviews: "2" }]);
});

test("retention drops a month past the longest plan from events and its copies alike", async () => {
  const { enforceRetention } = await import("./maintenance.js");
  const seed = new Seed(64);
  seed.visit({ who: "ancient", at: "2025-03-10T10:00:00+08:00", events: [{ name: "purchase", revenue: { orderId: "H1", amount: 5, currency: "TWD" } }] });
  seed.visit({ who: "recent", at: "2026-10-30T10:00:00+08:00", events: [{ name: "purchase", revenue: { orderId: "H2", amount: 5, currency: "TWD" } }] });
  await seed.write(pipeline);
  const report = await enforceRetention(pipeline, new Date("2026-11-01T00:00:00Z"), 400);
  expect(report).toEqual({ sites: 0, partitions: ["202503"] });
  for (const [table, time] of [["events_v2", "timestamp"], ["session_entries", "timestamp"], ["session_hours", "hour"], ["conversion_events", "timestamp"], ["order_index", "timestamp"]]) {
    expect(await ch.owner.select(`SELECT toYYYYMM(${time}) AS month, count() AS n FROM ${table} WHERE site_id = 64 GROUP BY month`, new Map())).toEqual([{ month: 202610, n: "1" }]);
  }
});

test("retention cuts at the site's local midnight, so the oldest kept day is whole in its timezone", async () => {
  const { enforceRetention } = await import("./maintenance.js");
  const seed = new Seed(66);
  seed.visit({ who: "before", at: "2026-10-30T15:59:00Z" });
  seed.visit({ who: "after", at: "2026-10-30T16:00:00Z" });
  await seed.write(pipeline);
  await ch.owner.insert("site_policies", [{ site_id: 66, org_id: "org_d", retention_days: 1, period_start: "2026-10-01 00:00:00", version: "1", timezone: "Asia/Taipei" }]);
  await enforceRetention(pipeline, new Date("2026-11-01T00:30:00Z"), 1125);
  expect(await ch.owner.select("SELECT distinct_id FROM events_v2 WHERE site_id = 66", new Map())).toEqual([{ distinct_id: "after" }]);
  expect(await ch.owner.select("SELECT toString(distinct_id_hash = cityHash64('after')) AS kept FROM first_touch FINAL WHERE site_id = 66", new Map())).toEqual([{ kept: "1" }]);
});

test("retention cuts conversion rollups, their ledger and the order index at the site's local midnight", async () => {
  const { enforceRetention } = await import("./maintenance.js");
  const { buildConversionDay } = await import("./conversions.js");
  const { calendarRows } = await import("../../edge/index.js");
  const site = 68;
  await ch.owner.insert("site_calendars", calendarRows(site, { timezone: "Asia/Taipei", gen: 1 }, new Date("2026-10-01T00:00:00Z")));
  await ch.owner.command("SYSTEM RELOAD DICTIONARY site_calendar_dict");
  const seed = new Seed(site);
  seed.visit({ who: "early", at: "2026-10-30T23:30:00+08:00", events: [{ name: "signup" }, { name: "purchase", revenue: { orderId: "C1", amount: 10, currency: "TWD" } }] });
  seed.visit({ who: "late", at: "2026-10-31T10:00:00+08:00", events: [{ name: "signup" }, { name: "purchase", revenue: { orderId: "C1", amount: 10, currency: "TWD" } }] });
  await seed.write(pipeline);
  for (const day of ["2026-10-30", "2026-10-31"]) await buildConversionDay(pipeline, { siteId: site, gen: 1, timezone: "Asia/Taipei" }, day);
  await ch.owner.insert("site_policies", [{ site_id: site, org_id: "org_f", retention_days: 1, period_start: "2026-10-01 00:00:00", version: "1", timezone: "Asia/Taipei" }]);
  await enforceRetention(pipeline, new Date("2026-11-01T00:30:00Z"), 1125);
  for (const table of ["credit_rollups", "conversion_rollup_days"]) {
    expect(await ch.owner.select(`SELECT DISTINCT toString(bucket) AS day FROM ${table} WHERE site_id = ${site}`, new Map()), table).toEqual([{ day: "2026-10-31" }]);
  }
  expect(await ch.owner.select(`SELECT DISTINCT order_id, toString(toDate(timestamp, 'Asia/Taipei')) AS day FROM order_index FINAL WHERE site_id = ${site}`, new Map())).toEqual([{ order_id: "C1", day: "2026-10-31" }]);
});

test("a deleted site's rows leave every table in DERIVED_TABLES", async () => {
  const { enforceRetention } = await import("./maintenance.js");
  const { SITE_TABLES } = await import("./derived.js");
  const { buildConversionDay } = await import("./conversions.js");
  const site = 67;
  const seed = new Seed(site);
  seed.visit({ who: "gone", at: "2026-10-30T10:00:00+08:00", channel: "Paid Search", referrer: "google.com", events: [{ path: "/" }, { name: "purchase", revenue: { orderId: "G1", amount: 10, currency: "TWD" } }] });
  seed.identify("gone", "gone-user", "2026-10-30T10:05:00+08:00");
  await seed.write(pipeline);
  const old = new Seed(site, "TWD", { target: "events", writer: "live" });
  old.visit({ who: "older", at: "2026-10-01T10:00:00+08:00" });
  await old.write(pipeline);
  await ch.owner.insert("site_calendars", [{ site_id: site, gen: 1, timezone: "UTC", valid_from: "2000-01-01 00:00:00", valid_to: "2099-12-31 23:59:59", offset_s: 0, published_at: "2026-10-01 00:00:00.000" }]);
  await buildConversionDay(pipeline, { siteId: site, gen: 1, timezone: "UTC" }, "2026-10-30");
  const holding = async () => {
    const counts = await Promise.all(
      SITE_TABLES.map(async (entry) => [entry.table, Number((await ch.owner.select<{ n: string }>(`SELECT count() AS n FROM ${entry.table} WHERE site_id = ${site}`, new Map()))[0]!.n)] as const),
    );
    return counts.filter(([, n]) => n > 0).map(([table]) => table);
  };
  expect(await holding()).toEqual(expect.arrayContaining(["credit_rollups", "conversion_rollup_days", "order_index", "visit_rollups", "device_touches"]));
  await ch.owner.insert("site_policies", [{ site_id: site, org_id: "org_e", retention_days: 0, period_start: "2026-10-01 00:00:00", version: "1", timezone: "UTC" }]);
  expect(await enforceRetention(pipeline, new Date("2026-11-01T00:00:00Z"), 1125)).toMatchObject({ sites: 1 });
  expect(await holding()).toEqual([]);
  expect(await enforceRetention(pipeline, new Date("2026-11-01T00:00:00Z"), 1125)).toMatchObject({ sites: 0 });
});
