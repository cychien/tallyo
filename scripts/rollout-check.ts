import { isDeepStrictEqual } from "node:util";

import { analyticsClickHouse } from "../analytics/clickhouse.js";
import { runQuery } from "../analytics/engine.js";
import { type ReportDefinitionInput, reportDefinitionSchema } from "../analytics/model.js";
import { createClickHouseHttp } from "../clickhouse/index.js";
import { addDays, localDate } from "../ingest/index.js";
import type { SiteHandle } from "../tenancy/index.js";

/**
 * `pnpm ch:rollout-check`: before a site enters ALL_TIME_ROLLUPS, answers a set of long-window
 * reports twice, from the rollups and from rows as today, and prints the site's share of the stored
 * size. Exits 1 when any report differs.
 *
 *   CLICKHOUSE_URL, CLICKHOUSE_OWNER_USER, CLICKHOUSE_OWNER_PASSWORD, CLICKHOUSE_ANALYTICS_PASSWORD,
 *   CLICKHOUSE_DATABASE (default tallyo), SITE (the site's ClickHouse id), CURRENCY (default TWD),
 *   DAYS (window length, over 90 so rollups answer; default 120)
 */
const env = (name: string, fallback?: string): string => {
  const value = process.env[name] ?? fallback;
  if (value === undefined) throw new Error(`Set ${name}`);
  return value;
};

const url = env("CLICKHOUSE_URL");
const database = env("CLICKHOUSE_DATABASE", "tallyo");
const site = Number(env("SITE"));
const days = Number(env("DAYS", "120"));
const owner = createClickHouseHttp({ url, user: env("CLICKHOUSE_OWNER_USER", "tallyo_owner"), password: env("CLICKHOUSE_OWNER_PASSWORD", "") });
const select = <Row>(text: string) => owner.select<Row>(text, new Map(), { settings: { database } });

const [current] = await select<{ g: number; timezone: string }>(`SELECT max(gen) AS g, argMax(timezone, gen) AS timezone FROM site_calendars WHERE site_id = ${site}`);
const calendar = current && { gen: Number(current.g), timezone: current.timezone };
const [build] = await select<{ build: number }>(
  `SELECT min(build) AS build FROM rollup_builds FINAL WHERE site_id = ${site} AND gen = ${calendar!.gen} AND completed_at IS NOT NULL`,
);
if (!build || Number(build.build) === 0) throw new Error(`site ${site} has no completed rollup build at generation ${calendar!.gen}`);
const [extent] = await select<{ first: string }>(`SELECT formatDateTime(min(first_event_at), '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS first FROM site_extents WHERE site_id = ${site}`);
const [policy] = await select<{ retention_days: number }>(`SELECT retention_days FROM site_policies FINAL WHERE site_id = ${site}`);

const handle = (ready: boolean) =>
  ({
    id: `site_${site}`,
    chId: site,
    timezone: calendar!.timezone,
    currency: env("CURRENCY", "TWD"),
    history: { firstEventAt: new Date(extent!.first.replace(/(\.\d{3})\d*Z$/, "$1Z")), retentionDays: Number(policy?.retention_days ?? 395) },
    rollups: ready ? { ready: true, gen: calendar!.gen, build: Number(build.build), timezone: calendar!.timezone } : { ready: false },
  }) as unknown as SiteHandle;

const analytics = analyticsClickHouse({ url, user: "tallyo_analytics", password: env("CLICKHOUSE_ANALYTICS_PASSWORD") });
const deps = { clickhouse: { run: <Row>(query: never, options: never) => analytics.run<Row>(query, { ...(options as object), cacheSeconds: 0, executionSeconds: 120 }) }, goals: async () => [], now: () => new Date() };
const today = localDate(new Date(), calendar!.timezone);
const range = { from: addDays(today, 1 - days), to: today };
const CASES: readonly [string, ReportDefinitionInput][] = [
  ["overview", { range, report: { kind: "trend", interval: "month", metrics: ["visitors", "sessions", "pageviews", "orders", "revenue", "paying_visitors"] } }],
  ["channel ranking", { range, report: { kind: "ranking", dimension: "channel", metrics: ["visitors", "sessions", "orders", "revenue"] } }],
  ["country ranking", { range, report: { kind: "ranking", dimension: "country", metrics: ["visitors", "orders", "revenue"] } }],
  ["page ranking", { range, report: { kind: "ranking", dimension: "page", metrics: ["pageviews", "visitors"], sort: "pageviews", limit: 20 } }],
  ["daily visitors", { range, report: { kind: "trend", interval: "day", metrics: ["visitors", "sessions", "pageviews"] } }],
];

let failed = 0;
for (const [name, input] of CASES) {
  const definition = reportDefinitionSchema.parse(input);
  const strip = (result: unknown) => {
    const { meta: _, ...rest } = result as { meta: unknown };
    return rest;
  };
  const fromRollups = strip(await runQuery(deps as never, handle(true), definition));
  const fromRows = strip(await runQuery(deps as never, handle(false), definition));
  const same = isDeepStrictEqual(fromRollups, fromRows);
  if (!same) failed++;
  console.log(`${same ? "equal" : "DIFFERS"}  ${name}, ${range.from} to ${range.to}`);
}
const storage = await select<{ table: string; bytes: string }>(
  `SELECT table, toString(sum(data_compressed_bytes)) AS bytes FROM system.parts WHERE database = '${database}' AND active
   AND table IN ('events_v2', 'visit_rollups', 'credit_rollups', 'device_touches', 'order_index', 'visitor_numbers', 'geo_mixed_rows') GROUP BY table ORDER BY table`,
);
for (const row of storage) console.log(`storage  ${row.table}  ${(Number(row.bytes) / 2 ** 30).toFixed(2)} GiB (all sites)`);
console.log(failed === 0 ? `site ${site}: every report equal, ready for ALL_TIME_ROLLUPS` : `site ${site}: ${failed} reports differ, keep it out of ALL_TIME_ROLLUPS`);
process.exitCode = failed === 0 ? 0 : 1;
