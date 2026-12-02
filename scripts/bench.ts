import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { analyticsClickHouse, type ReportDefinitionInput, reportDefinitionSchema, runQuery } from "../analytics/index.js";
import { type ClickHouseHttp, createClickHouseHttp, migrate } from "../clickhouse/index.js";
import type { IngestEnvelope, TrackedEvent } from "../ingest/index.js";
import type { ChSiteId, GoalId, OrgId, SiteHandle, SiteId } from "../tenancy/index.js";
import { calendarRows } from "../edge/index.js";
import { copyMovedRows, moveMonth, numberHistory, stageMonth } from "../workers/pipeline/backfill.js";
import { rebuildRollups } from "../workers/pipeline/calendar.js";
import { buildConversionRollups } from "../workers/pipeline/conversions.js";
import { writeEnvelopes } from "../workers/pipeline/consumer.js";

/**
 *   CLICKHOUSE_URL=... CLICKHOUSE_OWNER_PASSWORD=... [BENCH_ANALYTICS_PASSWORD=...] [MONTHS=38] [EVENTS_PER_MONTH=10000000]
 *   [RUNS=10] [THREADS=4] [SUITE=30d|all_time|all] [ONLY=<regex of report names>] [SKIP_SEED=1 | UNMERGED=1] [SKIP_MOVE=1] [BENCH_OUT=file.json] [BENCH_BASELINE=file.json] pnpm bench
 *
 * The seed lands in `events`, as production history, and then moves into events_v2 month by month
 * through the history backfill (workers/pipeline/backfill.ts), numbers and stamps included, unless
 * SKIP_MOVE is set (a run of main, which has no events_v2).
 *
 * BENCH_BASELINE compares each report with a run saved by BENCH_OUT, failing one more than 10% slower.
 * UNMERGED seeds without OPTIMIZE and with merges on session_hours stopped until the timings are done.
 */
const url = process.env.CLICKHOUSE_URL ?? "http://127.0.0.1:18123";
const ownerUser = process.env.CLICKHOUSE_OWNER_USER ?? "default";
const ownerPassword = process.env.CLICKHOUSE_OWNER_PASSWORD ?? "";
const database = process.env.BENCH_DATABASE ?? "tallyo_bench38";
const months = Number(process.env.MONTHS ?? 38);
const perMonth = Number(process.env.EVENTS_PER_MONTH ?? 10_000_000);
const runs = Number(process.env.RUNS ?? 10);
const threads = Number(process.env.THREADS ?? 4);
const suite = (process.env.SUITE ?? "all") as "30d" | "all_time" | "all";
const analyticsPassword = process.env.BENCH_ANALYTICS_PASSWORD ?? "bench";
const unmerged = !process.env.SKIP_SEED && Boolean(process.env.UNMERGED);
const SITE = Number(process.env.BENCH_SITE ?? 900);
const INGEST_SITE = SITE + 1;
const NOW = new Date("2026-11-01T04:00:00Z");
const START = new Date(Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth() - months, 1));
const MEASURED_EVENTS_PER_PERSON = 13;
/** Above the analytics profile's 10 s, so a slow report is measured rather than cut off. */
const BENCH_QUERY_LIMIT_S = 120;
const PERSONS_PER_CHUNK = 1_000_000;
const SEEDED_TABLES = ["events", "session_entries", "session_hours", "conversion_events", "first_touch"];
const MOVED_TABLES = ["events_v2", "device_touches", "visitor_numbers", "history_session_numbers", "number_counters", "site_extents", "recent_browser_events", "visit_rollups", "geo_mixed_rows", "rollup_builds"];

const owner = createClickHouseHttp({ url, user: ownerUser, password: ownerPassword });
const inDb: ClickHouseHttp = {
  select: (text, params, options) => owner.select(text, params, { ...options, settings: { ...options?.settings, database } }),
  insert: (table, rows, options) => owner.insert(table, rows, { ...options, settings: { ...options?.settings, database } }),
  command: (text, options) => owner.command(text, { settings: { ...options?.settings, database } }),
};

async function migrateBench(): Promise<void> {
  await owner.command(`CREATE DATABASE IF NOT EXISTS ${database}`);
  const dir = join(import.meta.dirname, "../clickhouse/migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).map((f) => ({ id: f.replace(/\.sql$/, ""), sql: readFileSync(join(dir, f), "utf8") }));
  await migrate(inDb, files, database);
  const identified = `IDENTIFIED WITH sha256_password BY '${analyticsPassword.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;
  await owner.command(`CREATE USER IF NOT EXISTS bench_analytics ${identified} DEFAULT DATABASE ${database}`);
  await owner.command(`ALTER USER bench_analytics ${identified} DEFAULT DATABASE ${database}`);
  await owner.command("GRANT role_analytics TO bench_analytics");
  await owner.command("ALTER USER bench_analytics DEFAULT ROLE role_analytics");
  await inDb.command(`INSERT INTO fx_rates VALUES ('2020-01-01', 'USD', 1), ('2020-01-01', 'TWD', 32), ('2020-01-01', 'JPY', 150)`);
  await inDb.command("SYSTEM RELOAD DICTIONARY fx_dict");
}

async function seed(): Promise<void> {
  for (const table of [...SEEDED_TABLES, ...(process.env.SKIP_MOVE ? [] : MOVED_TABLES)]) {
    await inDb.command(`ALTER TABLE ${table} DELETE WHERE site_id = ${SITE}`, { settings: { mutations_sync: 2 } });
  }
  if (unmerged) await inDb.command("SYSTEM STOP MERGES session_hours");
  const rangeSeconds = Math.round((NOW.getTime() - START.getTime()) / 1000);
  const persons = Math.round((months * perMonth) / MEASURED_EVENTS_PER_PERSON);
  const start = START.toISOString().slice(0, 19).replace("T", " ");
  const path = (rank: string) =>
    `multiIf(${rank} = 0, '/', ${rank} = 1, '/pricing', ${rank} = 2, '/signup', ${rank} = 3, '/checkout', ${rank} = 4, '/docs', concat(['/blog/', '/docs/', '/product/', '/help/', '/changelog/'][${rank} % 5 + 1], toString(${rank})))`;
  const zipf = (salt: string) => `toUInt32(floor(exp(((cityHash64(person, j, ${salt}) % 1000000000 + 0.5) / 1e9) * log(10001)))) - 1`;
  for (let offset = 0; offset < persons; offset += PERSONS_PER_CHUNK) {
    const started = Date.now();
    await inDb.command(
      `INSERT INTO events (event_id, site_id, timestamp, received_at, source, event, distinct_id, person_key, session_id, is_session_entry,
         hostname, url_path, session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
         session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword, session_landing_page,
         country, region, city, revenue, currency, order_id, properties)
       SELECT
         reinterpretAsUUID(concat(reinterpretAsFixedString(cityHash64(person, j, e, 'id1')), reinterpretAsFixedString(cityHash64(person, j, e, 'id2')))),
         ${SITE}, ts, ts, 'browser', ev, concat('anon-', toString(person)), concat('anon-', toString(person)),
         reinterpretAsUUID(concat(reinterpretAsFixedString(cityHash64(person, j, 's1')), reinterpretAsFixedString(cityHash64(person, j, 's2')))),
         toUInt8(e = 0), 'shop.example.com',
         multiIf(ev = 'signup', '/signup', ev = 'purchase', '/checkout', ${path("rank")}),
         channel, referrer, utm_source, utm_medium, campaign, '', '', '', landing,
         country, region, city,
         if(ev = 'purchase', toDecimal64(100 + (cityHash64(person, j, e, 'amt') % 3000), 4), toDecimal64(0, 4)),
         if(ev = 'purchase', if(cityHash64(person, j, e, 'ccy') % 10 = 0, 'USD', 'TWD'), ''),
         if(ev = 'purchase', hex(cityHash64(person, j, e, 'order')), ''),
         multiIf(ev = 'purchase', concat('{"plan":"', ['basic', 'pro', 'pro', 'team'][cityHash64(person, j, e, 'plan') % 4 + 1], '"}'),
                 ev = 'signup', concat('{"method":"', ['email', 'google', 'google'][cityHash64(person, j, e, 'm') % 3 + 1], '"}'), '{}')
       FROM (
         SELECT person, j, channel, referrer, utm_source, utm_medium, campaign, landing, country, region, city, e,
           toDateTime64('${start}', 3, 'UTC') + toIntervalMillisecond(toUInt64(session_offset) * 1000 + e * 30000 + cityHash64(person, j, e, 'dt') % 25000) AS ts,
           (cityHash64(person, j, e, 'kind') % 1000000) / 1e6 AS u_kind,
           if(e = 0, '$pageview', multiIf(u_kind < 0.055, 'signup', u_kind < 0.0825, 'purchase', '$pageview')) AS ev,
           if(e = 0, landing_rank, ${zipf("e, 'page'")}) AS rank
         FROM (
           SELECT number AS person,
             (cityHash64(number, 'u1') % 1000000000 + 0.5) / 1e9 AS u_start,
             1 + least(40, toUInt32(floor(-log((cityHash64(number, 'u2') % 1000000000 + 0.5) / 1e9) * 2.6))) AS n_sessions,
             (2 + 40 * ((cityHash64(number, 'u3') % 1000000000 + 0.5) / 1e9)) * 86400 AS gap_s,
             arrayJoin(range(n_sessions)) AS j,
             toInt64(u_start * ${rangeSeconds} + j * gap_s + ((cityHash64(number, j, 'jit') % 1000000) / 1e6 - 0.5) * gap_s * 0.8) AS session_offset,
             ['Direct', 'Organic Search', 'Organic Search', 'Referral', 'Paid Search', 'Organic Social', 'Email', 'Paid Social', 'Display', 'Direct'][cityHash64(number, j, 'ch') % 10 + 1] AS channel,
             multiIf(channel IN ('Organic Search', 'Paid Search'), 'google.com', channel IN ('Organic Social', 'Paid Social'), 'facebook.com', channel = 'Referral', 'blog.example.org', '') AS referrer,
             multiIf(channel = 'Paid Search', 'google', channel = 'Paid Social', 'facebook', channel = 'Email', 'newsletter', '') AS utm_source,
             multiIf(channel = 'Paid Search', 'cpc', channel = 'Paid Social', 'paid_social', channel = 'Email', 'email', '') AS utm_medium,
             if(utm_source = '', '', ['brand', 'generic', 'autumn', 'spring'][cityHash64(number, j, 'cmp') % 4 + 1]) AS campaign,
             toUInt32(floor(exp(((cityHash64(number, j, 0, 'page') % 1000000000 + 0.5) / 1e9) * log(10001)))) - 1 AS landing_rank,
             ${path("landing_rank")} AS landing,
             ['US', 'US', 'US', 'TW', 'TW', 'JP', 'DE', 'GB', 'IN', 'BR', 'FR', 'CA'][cityHash64(number, 'geo') % 12 + 1] AS country,
             cityHash64(number, 'city') % 2000 AS city_no,
             concat(country, '-', toString(city_no % 40)) AS region,
             concat('City ', toString(city_no)) AS city,
             1 + least(60, toUInt32(floor(-log((cityHash64(number, j, 'len') % 1000000000 + 0.5) / 1e9) * 4.0))) AS n_events
           FROM numbers(${offset}, ${Math.min(PERSONS_PER_CHUNK, persons - offset)})
           WHERE session_offset >= 0 AND session_offset < ${rangeSeconds}
         )
         ARRAY JOIN range(n_events) AS e
       )`,
      { settings: { max_insert_threads: 4, max_threads: 8, optimize_on_insert: unmerged ? 0 : 1, max_execution_time: 0 } },
    );
    console.log(`seeded persons ${offset}..${Math.min(offset + PERSONS_PER_CHUNK, persons)} of ${persons} in ${Math.round((Date.now() - started) / 1000)} s`);
  }
  if (unmerged) return;
  for (const table of SEEDED_TABLES) {
    await inDb.command(`OPTIMIZE TABLE ${table} FINAL`, { settings: { max_threads: 8, max_execution_time: 0 } }).catch(() => undefined);
  }
}

async function readySite(): Promise<SiteHandle> {
  const builtCurrent = async () =>
    Number(
      (
        await inDb.select<{ n: string }>(
          `SELECT toString(count()) AS n FROM rollup_builds FINAL WHERE site_id = ${SITE} AND completed_at IS NOT NULL
           AND gen = (SELECT max(gen) FROM site_calendars WHERE site_id = ${SITE})`,
          new Map(),
        )
      )[0]!.n,
    ) > 0;
  while (!(await builtCurrent())) await rebuildRollups(inDb, new Date(Date.now() + 10 * 60_000));
  await inDb.insert("site_policies", [{ site_id: SITE, org_id: "org_bench01", retention_days: 1125, period_start: "2026-10-01 00:00:00", version: "1", timezone: site.timezone }]);
  for (let started = Date.now(); ; ) {
    const { built } = await buildConversionRollups(inDb, NOW);
    if (built === 0) break;
    console.log(`built ${built} conversion days (${Math.round((Date.now() - started) / 1000)} s)`);
  }
  // Production merges these continuously; the bench measures that steady state.
  for (const table of ["visit_rollups", "credit_rollups", "order_index", "session_hours"]) {
    await inDb.command(`OPTIMIZE TABLE ${table} FINAL`, { settings: { max_threads: 8, max_execution_time: 0 } });
  }
  const [extent] = await inDb.select<{ first: string }>(
    `SELECT formatDateTime(min(first_event_at), '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS first FROM site_extents WHERE site_id = ${SITE}`,
    new Map(),
  );
  const [built] = await inDb.select<{ build: number; n: string }>(
    `SELECT min(build) AS build, toString(count()) AS n FROM rollup_builds FINAL
     WHERE site_id = ${SITE} AND gen = (SELECT max(gen) FROM site_calendars WHERE site_id = ${SITE}) AND completed_at IS NOT NULL`,
    new Map(),
  );
  const history = { firstEventAt: new Date(extent!.first.replace(/(\.\d{3})\d*Z$/, "$1Z")), retentionDays: 1125 };
  const [calendar] = await inDb.select<{ gen: number }>(`SELECT max(gen) AS gen FROM site_calendars WHERE site_id = ${SITE}`, new Map());
  const rollups = Number(built!.n) > 0 ? { ready: true, gen: Number(calendar!.gen), build: Number(built!.build), timezone: site.timezone } : { ready: false };
  return { ...site, history, rollups, excludedVisitors: 0 } as unknown as SiteHandle;
}

async function moveHistory(): Promise<void> {
  const [left] = await inDb.select<{ n: string }>(`SELECT toString(count()) AS n FROM events WHERE site_id = ${SITE}`, new Map());
  if (Number(left!.n) === 0) return;
  for (const chId of [SITE, INGEST_SITE]) await inDb.insert("site_calendars", calendarRows(chId, { timezone: site.timezone, gen: 1 }, new Date()));
  await inDb.command("SYSTEM RELOAD DICTIONARY site_calendar_dict");
  const started = Date.now();
  const numbered = await numberHistory(inDb, new Date());
  console.log(`numbered ${numbered.visitors} persons and ${numbered.sessions} sessions in ${Math.round((Date.now() - started) / 1000)} s`);
  const months = await inDb.select<{ partition: string }>("SELECT DISTINCT _partition_id AS partition FROM events ORDER BY partition", new Map());
  for (const { partition } of months) {
    const at = Date.now();
    await stageMonth(inDb, partition);
    await moveMonth(inDb, partition, new Date());
    console.log(`moved ${partition} in ${Math.round((Date.now() - at) / 1000)} s`);
  }
  await inDb.command("OPTIMIZE TABLE events_v2 FINAL", { settings: { max_threads: 8, max_execution_time: 0 } }).catch(() => undefined);
}

let site = {
  id: "site_bench01" as SiteId,
  orgId: "org_bench01" as OrgId,
  chId: SITE as ChSiteId,
  name: "bench",
  domain: "",
  timezone: "Asia/Taipei",
  currency: "TWD",
  pinnedGoals: [],
  history: { firstEventAt: undefined, retentionDays: 1125 },
  excludedVisitors: 0,
  rollups: { ready: false },
} as unknown as SiteHandle;

const SIGNUP = "goal_benchsignup" as GoalId;
const ALL_TIME = { preset: "all_time" } as const;
const OVERVIEW = ["visitors", "sessions", "pageviews", "bounce_rate", "revenue", "revenue_rate", { goal: SIGNUP, measure: "rate" }] as const;
const PRICING = { match: { kind: "pageview", path: "/pricing" } } as const;
const PURCHASE = { match: { kind: "event", event: "purchase" } } as const;

interface BenchQuery {
  readonly suite: "30d" | "all_time";
  readonly p95BudgetMs?: number;
  readonly definition: ReportDefinitionInput;
}

const QUERIES: Readonly<Record<string, BenchQuery>> = {
  "overview, 30 d": { suite: "30d", definition: { range: { last: "30d" }, report: { kind: "trend", interval: "day", metrics: [...OVERVIEW] } } },
  "overview filtered (channel + country), 30 d": {
    suite: "30d",
    definition: {
      range: { last: "30d" },
      filters: [{ dimension: "channel", op: "is", values: ["Organic Search", "Paid Social"] }, { dimension: "country", op: "is", values: ["TW"] }],
      report: { kind: "trend", interval: "day", metrics: ["visitors", "sessions", "revenue", "paying_visitors", { goal: SIGNUP, measure: "rate" }] },
    },
  },
  "channel ranking, 30 d": { suite: "30d", definition: { range: { last: "30d" }, report: { kind: "ranking", dimension: "channel", metrics: ["visitors", "paying_visitors", "revenue", { goal: SIGNUP, measure: "conversions" }], sort: "revenue" } } },
  "city ranking, page filter, 30 d": { suite: "30d", definition: { range: { last: "30d" }, filters: [{ dimension: "page", op: "contains", values: ["pricing"] }], report: { kind: "ranking", dimension: "city", metrics: ["visitors", "revenue"], sort: "revenue" } } },
  "campaign ranking, first touch, 30 d": { suite: "30d", definition: { range: { last: "30d" }, attribution: "first_touch", report: { kind: "ranking", dimension: "campaign", metrics: ["visitors", "revenue"] } } },
  "funnel, channel breakdown, country filter, 30 d": {
    suite: "30d",
    definition: { range: { last: "30d" }, filters: [{ dimension: "country", op: "is", values: ["TW"] }], report: { kind: "funnel", steps: [PRICING, { goal: SIGNUP }, PURCHASE], breakdown: "channel" } },
  },
  "funnel, 30 d": { suite: "30d", definition: { range: { last: "30d" }, report: { kind: "funnel", steps: [PRICING, { goal: SIGNUP }, PURCHASE] } } },

  "overview, all time": { suite: "all_time", p95BudgetMs: 300, definition: { range: ALL_TIME, report: { kind: "trend", interval: "month", metrics: [...OVERVIEW] } } },
  "overview, channel filter, all time": { suite: "all_time", p95BudgetMs: 300, definition: { range: ALL_TIME, filters: [{ dimension: "channel", op: "is", values: ["Email"] }], report: { kind: "trend", interval: "month", metrics: [...OVERVIEW] } } },
  "overview, country filter, all time": { suite: "all_time", p95BudgetMs: 300, definition: { range: ALL_TIME, filters: [{ dimension: "country", op: "is", values: ["TW"] }], report: { kind: "trend", interval: "month", metrics: [...OVERVIEW] } } },
  "channel ranking, all time": { suite: "all_time", p95BudgetMs: 300, definition: { range: ALL_TIME, report: { kind: "ranking", dimension: "channel", metrics: ["visitors", "sessions", "orders", "revenue", { goal: SIGNUP, measure: "conversions" }] } } },
  "country ranking, channel filter, all time": { suite: "all_time", p95BudgetMs: 300, definition: { range: ALL_TIME, filters: [{ dimension: "channel", op: "is", values: ["Paid Search"] }], report: { kind: "ranking", dimension: "country", metrics: ["visitors", "revenue"] } } },
  "page ranking, all time": { suite: "all_time", p95BudgetMs: 1000, definition: { range: ALL_TIME, report: { kind: "ranking", dimension: "page", metrics: ["pageviews", "visitors"], sort: "pageviews" } } },
  "city ranking, all time": { suite: "all_time", p95BudgetMs: 1000, definition: { range: ALL_TIME, report: { kind: "ranking", dimension: "city", metrics: ["pageviews", "visitors"], sort: "pageviews" } } },
  "page ranking by visitors, all time": { suite: "all_time", p95BudgetMs: 3000, definition: { range: ALL_TIME, report: { kind: "ranking", dimension: "page", metrics: ["visitors", "pageviews"], sort: "visitors" } } },
  "overview, page and channel filters, all time": {
    suite: "all_time",
    p95BudgetMs: 3000,
    definition: { range: ALL_TIME, filters: [{ dimension: "page", op: "contains", values: ["pricing"] }, { dimension: "channel", op: "is", values: ["Email"] }], report: { kind: "trend", interval: "month", metrics: [...OVERVIEW] } },
  },
  "steep funnel, channel breakdown, all time": {
    suite: "all_time",
    p95BudgetMs: 3000,
    definition: { range: ALL_TIME, report: { kind: "funnel", steps: [PRICING, { match: { kind: "pageview", path: "/docs/1001" } }, PURCHASE], breakdown: "channel" } },
  },
  "wide funnel, channel breakdown, all time": {
    suite: "all_time",
    p95BudgetMs: 8000,
    definition: { range: ALL_TIME, report: { kind: "funnel", steps: [PRICING, { goal: SIGNUP }, PURCHASE], breakdown: "channel" } },
  },
};

interface Measured {
  readonly name: string;
  readonly suite: BenchQuery["suite"];
  readonly p95BudgetMs: number | undefined;
  readonly p50: number;
  readonly p95: number;
  readonly cpuMs: number;
  readonly rows: number;
  readonly checksum: string;
  readonly errors: number;
}

async function measureReports(): Promise<Measured[]> {
  const runId = `bench_${Date.now().toString(36)}`;
  let tag = "";
  const benchFetch: typeof fetch = (input, init) => {
    const target = new URL(String(input));
    target.searchParams.set("log_comment", tag);
    target.searchParams.set("database", database);
    target.searchParams.set("max_threads", String(threads));
    target.searchParams.set("max_execution_time", String(BENCH_QUERY_LIMIT_S));
    return fetch(target, init);
  };
  const analytics = analyticsClickHouse({ url, user: process.env.BENCH_ANALYTICS_USER ?? "bench_analytics", password: analyticsPassword, fetch: benchFetch });
  // The query cache would answer repeats; the bench measures the query, so it bypasses the cache.
  const deps = {
    clickhouse: { run: <Row>(query: Parameters<typeof analytics.run>[0], options: { signal?: AbortSignal | undefined }) => analytics.run<Row>(query as never, { ...options, cacheSeconds: 0 }) },
    goals: async () => [{ id: SIGNUP, name: "Signup", matcher: { kind: "event" as const, event: "signup", where: [] }, deletedAt: null }],
    now: () => NOW,
  };
  const reports: { name: string; query: BenchQuery; checksum: string; errors: number }[] = [];
  for (const [name, query] of Object.entries(QUERIES)) {
    if (suite !== "all" && query.suite !== suite) continue;
    if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) continue;
    const report = { name, query, checksum: "", errors: 0 };
    const run = async () => createHash("sha256").update(JSON.stringify(await runQuery(deps as never, site, reportDefinitionSchema.parse(query.definition)))).digest("hex").slice(0, 12);
    tag = `${runId}:warmup:${name}`;
    try {
      report.checksum = await run();
    } catch (error) {
      report.errors++;
      console.error(`${name}: ${(error as Error).message.slice(0, 200)}`);
      reports.push(report);
      continue;
    }
    for (let i = 0; i < runs; i++) {
      tag = `${runId}:timed:${name}#${i}`;
      try {
        if ((await run()) !== report.checksum) report.errors++;
      } catch (error) {
        report.errors++;
        console.error(`${name}: ${(error as Error).message.slice(0, 200)}`);
      }
    }
    reports.push(report);
  }
  const server = await serverTimings(runId);
  return reports.map(({ name, query, checksum, errors }) => {
    const timing = server.get(name);
    return {
      name,
      suite: query.suite,
      p95BudgetMs: query.p95BudgetMs,
      p50: percentile(timing?.ms ?? [], 0.5),
      p95: percentile(timing?.ms ?? [], 0.95),
      cpuMs: percentile(timing?.cpuMs ?? [], 0.5),
      rows: timing?.rows ?? 0,
      checksum,
      errors,
    };
  });
}

function percentile(values: readonly number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] ?? NaN);
}

/** Server time per report run: the sum over the queries one run sends (a coverage read and the report). */
async function serverTimings(runId: string): Promise<Map<string, { ms: number[]; cpuMs: number[]; rows: number }>> {
  const result = new Map<string, { ms: number[]; cpuMs: number[]; rows: number }>();
  await owner.command("SYSTEM FLUSH LOGS");
  const rows = await owner.select<{ name: string; ms: number[]; cpu: number[]; rows: string }>(
    `SELECT name, groupArray(ms) AS ms, groupArray(cpu) AS cpu, toString(intDiv(sum(rows), count())) AS rows
     FROM (SELECT log_comment, substring(log_comment, length({prefix:String}) + 1, position(log_comment, '#') - length({prefix:String}) - 1) AS name,
             sum(query_duration_ms) AS ms, sum(intDiv(ProfileEvents['OSCPUVirtualTimeMicroseconds'], 1000)) AS cpu, sum(read_rows) AS rows
           FROM system.query_log
           WHERE type = 'QueryFinish' AND startsWith(log_comment, {prefix:String})
           GROUP BY log_comment)
     GROUP BY name`,
    new Map([["prefix", `${runId}:timed:`]]),
  );
  for (const row of rows) result.set(row.name, { ms: row.ms.map(Number), cpuMs: row.cpu.map(Number), rows: Number(row.rows) });
  return result;
}

async function storage(): Promise<{ table: string; rows: number; bytes: number }[]> {
  const rows = await owner.select<{ table: string; rows: string; bytes: string }>(
    `SELECT table, toString(sum(rows)) AS rows, toString(sum(data_compressed_bytes)) AS bytes
     FROM system.parts WHERE database = {db:String} AND active GROUP BY table ORDER BY sum(data_compressed_bytes) DESC`,
    new Map([["db", database]]),
  );
  return rows.map((row) => ({ table: row.table, rows: Number(row.rows), bytes: Number(row.bytes) }));
}

async function ingestBatch(): Promise<number> {
  for (const table of [...SEEDED_TABLES, ...MOVED_TABLES]) await inDb.command(`ALTER TABLE ${table} DELETE WHERE site_id = ${INGEST_SITE}`, { settings: { mutations_sync: 2 } });
  const at = Date.now();
  const envelopes: IngestEnvelope[] = Array.from({ length: 100 }, (_, envelope) => ({
    v: 1,
    site: { chId: INGEST_SITE, currency: "TWD" },
    receivedAt: new Date(at).toISOString(),
    source: "browser",
    geo: { country: "TW", region: "TW-TPE", city: "Taipei" },
    events: Array.from({ length: 100 }, (_, index): TrackedEvent => {
      const session = envelope * 25 + Math.floor(index / 4);
      return {
        kind: "track",
        eventId: crypto.randomUUID(),
        name: index % 4 === 3 && session % 10 === 0 ? "signup" : "$pageview",
        timestamp: new Date(at - 60_000 + index * 100).toISOString(),
        distinctId: `ingest-${session % 1500}`,
        session: {
          id: crypto.randomUUID(),
          isEntry: index % 4 === 0,
          channel: session % 3 === 0 ? "Organic Search" : "Direct",
          referrerDomain: session % 3 === 0 ? "google.com" : "",
          utm: { source: "", medium: "", campaign: "", content: "", term: "" },
          keyword: "",
          landingPage: "/",
        },
        hostname: "shop.example.com",
        path: ["/", "/pricing", "/blog/a", "/checkout"][index % 4]!,
        properties: {},
      };
    }),
  }));
  const started = performance.now();
  await writeEnvelopes(inDb, envelopes, { target: "events_v2", writer: "live" });
  return Math.round(performance.now() - started);
}

async function main(): Promise<void> {
  await migrateBench();
  if (!process.env.SKIP_SEED) {
    const started = Date.now();
    await seed();
    console.log(`seeded in ${Math.round((Date.now() - started) / 1000)} s`);
  }
  if (!process.env.SKIP_MOVE) await moveHistory();
  if (process.env.COPY_MOVED) {
    for (const { partition } of await inDb.select<{ partition: string }>("SELECT DISTINCT partition_id AS partition FROM events_migration FINAL WHERE done = 1 ORDER BY partition", new Map())) {
      await copyMovedRows(inDb, partition);
    }
  }
  const [count] = await inDb.select<{ n: string; persons: string }>(`SELECT toString(count()) AS n, toString(uniqExact(person_id)) AS persons FROM site_events(site_id = ${SITE})`, new Map());
  site = await readySite();
  console.log(`site ${SITE}: ${count!.n} events, ${count!.persons} persons, ${months} months, ${threads} query threads, rollups ${JSON.stringify(site.rollups)}`);

  const reports = await measureReports();
  if (unmerged) await inDb.command("SYSTEM START MERGES session_hours");
  const ingestMs = await ingestBatch();
  const tables = await storage();
  const baseline = process.env.BENCH_BASELINE ? (JSON.parse(readFileSync(process.env.BENCH_BASELINE, "utf8")) as { reports: Measured[] }).reports : [];

  let failures = 0;
  let errors = 0;
  for (const report of reports) {
    const before = baseline.find((entry) => entry.name === report.name);
    const slower = before !== undefined && report.p95 > before.p95 * 1.1;
    const verdict = report.errors > 0 ? "ERROR" : (report.p95BudgetMs !== undefined && report.p95 > report.p95BudgetMs) || slower ? "FAIL" : "ok";
    if (verdict !== "ok") failures++;
    errors += report.errors;
    console.log(
      `${report.name.padEnd(48)} p50 ${String(report.p50).padStart(6)}  p95 ${String(report.p95).padStart(6)} ms  cpu ${String(report.cpuMs).padStart(6)} ms  ` +
        `rows ${(report.rows / 1e6).toFixed(1).padStart(6)}M  budget ${String(report.p95BudgetMs ?? "main").padStart(5)}${before ? `  main p95 ${before.p95}` : ""}  ${verdict}  ${report.checksum}`,
    );
  }
  const events = tables.find((table) => table.table === "events")?.bytes ?? 0;
  for (const table of tables) {
    console.log(`storage ${table.table.padEnd(32)} ${(table.bytes / 2 ** 20).toFixed(1).padStart(10)} MiB  ${String(table.rows).padStart(12)} rows  ${events ? ((100 * table.bytes) / events).toFixed(1) : "-"}% of events`);
  }
  console.log(`ingest 10,000 events in ${ingestMs} ms (budget 5000)${ingestMs > 5000 ? "  FAIL" : ""}`);
  if (ingestMs > 5000) failures++;
  console.log(`METRIC failures=${failures} errors=${errors} ingest_ms=${ingestMs} runs=${runs} threads=${threads}`);
  if (process.env.BENCH_OUT) writeFileSync(process.env.BENCH_OUT, JSON.stringify({ at: new Date().toISOString(), months, perMonth, threads, reports, tables, ingestMs }, null, 2));
}

await main();
