import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { analyticsClickHouse, reportDefinitionSchema, runQuery } from "../analytics/index.js";
import { createClickHouseHttp, migrate } from "../clickhouse/index.js";
import type { ChSiteId, GoalId, OrgId, SiteHandle, SiteId } from "../tenancy/index.js";

/**
 * A3's measurement: a site with EVENTS_PER_MONTH events in the 30-day window plus 90 days of
 * earlier history (for the last non-direct lookback), then the heaviest reports through `runQuery`
 * as the analytics user (its profile caps max_threads at 2), RUNS times each, p50 and p95 in ms.
 * Run it from Taiwan against the real box for A3; locally it only ranks the queries.
 *
 *   CLICKHOUSE_URL=... CLICKHOUSE_OWNER_PASSWORD=... [BENCH_ANALYTICS_PASSWORD=...] [EVENTS_PER_MONTH=10000000]
 *   [RUNS=10] [SKIP_SEED=1 | UNMERGED=1] pnpm bench
 * UNMERGED seeds without OPTIMIZE, without collapsing rows on insert, and with merges on session_hours
 * stopped until the timings are done: one session_hours row per event, the worst case of a live table
 * fed by small inserts.
 * On a reachable box, set BENCH_ANALYTICS_PASSWORD, and drop the bench database and user afterwards.
 */
const url = process.env.CLICKHOUSE_URL ?? "http://127.0.0.1:18123";
const ownerUser = process.env.CLICKHOUSE_OWNER_USER ?? "default";
const ownerPassword = process.env.CLICKHOUSE_OWNER_PASSWORD ?? "";
const database = process.env.BENCH_DATABASE ?? "tallyo_bench";
const perMonth = Number(process.env.EVENTS_PER_MONTH ?? 10_000_000);
const runs = Number(process.env.RUNS ?? 10);
const analyticsPassword = process.env.BENCH_ANALYTICS_PASSWORD ?? "bench";
const unmerged = !process.env.SKIP_SEED && Boolean(process.env.UNMERGED);
const SEED_CHUNK = 2_000_000;
const SITE = 900;
const NOW = new Date("2026-11-01T04:00:00Z");

const owner = createClickHouseHttp({ url, user: ownerUser, password: ownerPassword });
const inDb = {
  select: <Row>(text: string, params: ReadonlyMap<string, string>) => owner.select<Row>(text, params, { settings: { database } }),
  insert: <Row>(table: string, rows: readonly Row[]) => owner.insert(table, rows, { settings: { database } }),
  command: (text: string, options?: { settings?: Record<string, string | number> }) =>
    owner.command(text, { settings: { ...options?.settings, database } }),
};

async function seed(): Promise<void> {
  await owner.command(`CREATE DATABASE IF NOT EXISTS ${database}`);
  const dir = join(import.meta.dirname, "../clickhouse/migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).map((f) => ({ id: f.replace(/\.sql$/, ""), sql: readFileSync(join(dir, f), "utf8") }));
  await migrate(inDb, files, database);
  const identified = `IDENTIFIED WITH sha256_password BY '${analyticsPassword.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;
  await owner.command(`CREATE USER IF NOT EXISTS bench_analytics ${identified} DEFAULT DATABASE ${database}`);
  await owner.command(`ALTER USER bench_analytics ${identified} DEFAULT DATABASE ${database}`);
  await owner.command("GRANT role_analytics TO bench_analytics");
  await owner.command("ALTER USER bench_analytics DEFAULT ROLE role_analytics");
  // first_touch too, or a reseed doubles the rows first-touch reports read.
  for (const table of [...SEEDED_TABLES, "first_touch"]) {
    await inDb.command(`ALTER TABLE ${table} DELETE WHERE site_id = ${SITE}`, { settings: { mutations_sync: 2 } });
  }
  if (unmerged) await inDb.command("SYSTEM STOP MERGES session_hours");
  await inDb.command(
    `INSERT INTO fx_rates VALUES ('2026-01-01', 'USD', 1), ('2026-01-01', 'TWD', 32), ('2026-01-01', 'JPY', 150)`,
  );
  await inDb.command("SYSTEM RELOAD DICTIONARY fx_dict");
  // 30 days at perMonth plus 90 days of history at a third of the rate, in sessions of about four
  // events; half the sessions Direct; persons return across sessions; 2% of events are purchases.
  const days = 120;
  const total = Math.round(perMonth + (perMonth / 30) * 90 * 0.33);
  const start = new Date(NOW.getTime() - days * 86_400_000).toISOString().slice(0, 19).replace("T", " ");
  const channels = "['Direct','Direct','Direct','Organic Search','Paid Search','Organic Social','Paid Social','Email','Referral','Direct']";
  // Chunks keep each statement well under a proxy's response timeout (Cloudflare's is 100 s).
  for (let offset = 0; offset < total; offset += SEED_CHUNK) {
    await inDb.command(
      `INSERT INTO events (event_id, site_id, timestamp, received_at, source, event, distinct_id, person_key, session_id, is_session_entry,
         hostname, url_path, session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
         session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword, session_landing_page,
         country, region, city, revenue, currency, order_id, properties)
       SELECT generateUUIDv4(number), ${SITE}, ts, ts, 'browser', ev, concat('anon-', toString(person)), concat('anon-', toString(person)),
         reinterpretAsUUID(sipHash128(toString(session))), toUInt8(number % 4 = 0), 'shop.example.com',
         ['/','/pricing','/blog/a','/blog/b','/checkout','/product/1'][1 + (number % 6)], ch, if(ch = 'Direct', '', 'google.com'), '', '',
         ['brand','generic','autumn',''][1 + (session % 4)], '', '', '', ['/','/pricing','/blog/a'][1 + (session % 3)],
         ['TW','TW','TW','JP','US'][1 + (person % 5)], ['TW-TPE','TW-KHH','TW-TXG','JP-13','US-CA'][1 + (person % 5)],
         ['Taipei','Kaohsiung','Taichung','Tokyo','San Francisco'][1 + (person % 5)],
         if(ev = 'purchase', 100 + (number % 3000), 0), if(ev = 'purchase', 'TWD', ''), if(ev = 'purchase', concat('o', toString(number)), ''),
         if(ev = 'purchase', '{"plan":"pro"}', '{}')
       FROM (
         SELECT number, intDiv(number, 4) AS session, cityHash64(intDiv(number, 4)) % ${Math.round(total / 9)} AS person,
           toDateTime64('${start}', 3, 'UTC') + toIntervalMillisecond(
             if(number < ${total - perMonth}, (number * 7919) % ${90 * 86_400_000}, ${90 * 86_400_000} + ((number * 7919) % ${30 * 86_400_000}))) AS ts,
           ${channels}[1 + (cityHash64(intDiv(number, 4)) % 10)] AS ch,
           multiIf(number % 50 = 0, 'purchase', number % 23 = 0, 'signup', '$pageview') AS ev
         FROM numbers(${offset}, ${Math.min(SEED_CHUNK, total - offset)})
       )`,
      { settings: { max_insert_threads: 4, max_threads: 8, optimize_on_insert: unmerged ? 0 : 1 } },
    );
  }
  if (unmerged) return;
  for (const table of SEEDED_TABLES) {
    await inDb.command(`OPTIMIZE TABLE ${table} FINAL`, { settings: { max_threads: 8 } }).catch(() => undefined);
  }
}

const SEEDED_TABLES = ["events", "session_entries", "session_hours", "conversion_events"];

const site = {
  id: "site_bench01" as SiteId,
  orgId: "org_bench01" as OrgId,
  chId: SITE as ChSiteId,
  name: "bench",
  domain: "",
  timezone: "Asia/Taipei",
  currency: "TWD",
  pinnedGoals: [],
} as unknown as SiteHandle;

const SIGNUP = "goal_benchsignup" as GoalId;
const QUERIES = {
  "overview, 30 d": { range: { last: "30d" }, report: { kind: "trend", interval: "day", metrics: ["visitors", "sessions", "pageviews", "revenue", "revenue_rate", { goal: SIGNUP, measure: "rate" }] } },
  "overview filtered (channel + country), last non-direct": {
    range: { last: "30d" },
    filters: [{ dimension: "channel", op: "is", values: ["Organic Search", "Paid Social"] }, { dimension: "country", op: "is", values: ["TW"] }],
    report: { kind: "trend", interval: "day", metrics: ["visitors", "sessions", "revenue", "paying_visitors", { goal: SIGNUP, measure: "rate" }] },
  },
  "channel ranking, last non-direct": { range: { last: "30d" }, report: { kind: "ranking", dimension: "channel", metrics: ["visitors", "paying_visitors", "revenue", { goal: SIGNUP, measure: "conversions" }], sort: "revenue" } },
  "city ranking, last non-direct, filtered": { range: { last: "30d" }, filters: [{ dimension: "page", op: "contains", values: ["pricing"] }], report: { kind: "ranking", dimension: "city", metrics: ["visitors", "revenue"], sort: "revenue" } },
  "campaign ranking, first touch": { range: { last: "30d" }, attribution: "first_touch", report: { kind: "ranking", dimension: "campaign", metrics: ["visitors", "revenue"] } },
  "funnel with channel breakdown, filtered": {
    range: { last: "30d" },
    filters: [{ dimension: "country", op: "is", values: ["TW"] }],
    report: { kind: "funnel", steps: [{ match: { kind: "pageview", path: "/pricing" } }, { goal: SIGNUP }, { match: { kind: "event", event: "purchase" } }], breakdown: "channel" },
  },
} as const;

async function main(): Promise<void> {
  if (!process.env.SKIP_SEED) {
    const started = Date.now();
    await seed();
    const [count] = await inDb.select<{ n: string; hours: string }>(
      `SELECT (SELECT count() FROM events WHERE site_id = ${SITE}) AS n, (SELECT count() FROM session_hours WHERE site_id = ${SITE}) AS hours`,
      new Map(),
    );
    console.log(`seeded ${count!.n} events (${count!.hours} session_hours rows) in ${Math.round((Date.now() - started) / 1000)} s`);
  }
  const runId = `bench_${Date.now().toString(36)}`;
  let tag = "";
  // Tags every query in system.query_log, so timings are the server's, without the network; pins the
  // bench database (the user's default is whichever database was seeded last); lifts the profile's
  // 10 s limit so a slow report is measured rather than cut off.
  const tagged: typeof fetch = (input, init) => {
    const target = new URL(String(input));
    target.searchParams.set("log_comment", tag);
    target.searchParams.set("database", database);
    target.searchParams.set("max_execution_time", "120");
    return fetch(target, init);
  };
  const deps = {
    clickhouse: analyticsClickHouse({ url, user: process.env.BENCH_ANALYTICS_USER ?? "bench_analytics", password: analyticsPassword, fetch: tagged }),
    goals: async () => [{ id: SIGNUP, name: "Signup", matcher: { kind: "event" as const, event: "signup", where: [] }, deletedAt: null }],
    now: () => NOW,
  };
  // The query cache would answer repeats; the bench measures the query, so it bypasses the cache.
  const uncached = { ...deps, clickhouse: { run: <Row>(query: Parameters<typeof deps.clickhouse.run>[0], options: { signal?: AbortSignal | undefined }) => deps.clickhouse.run<Row>(query as never, { ...options, cacheSeconds: 0 }) } };
  const reports: { name: string; checksum: string; clientMs: number[]; errors: number }[] = [];
  for (const [name, input] of Object.entries(QUERIES)) {
    const definition = reportDefinitionSchema.parse(input);
    const report = { name, checksum: "", clientMs: [] as number[], errors: 0 };
    tag = `${runId}:warmup:${name}`;
    try {
      report.checksum = createHash("sha256").update(JSON.stringify(await runQuery(uncached as never, site, definition))).digest("hex").slice(0, 12);
    } catch (error) {
      report.errors++;
      console.error(`${name} warm-up: ${(error as Error).message.slice(0, 200)}`);
    }
    tag = `${runId}:timed:${name}`;
    for (let i = 0; i < runs; i++) {
      const started = performance.now();
      try {
        const result = await runQuery(uncached as never, site, definition);
        if (createHash("sha256").update(JSON.stringify(result)).digest("hex").slice(0, 12) !== report.checksum) report.errors++;
      } catch (error) {
        report.errors++;
        console.error(`${name}: ${(error as Error).message.slice(0, 200)}`);
      }
      report.clientMs.push(performance.now() - started);
    }
    reports.push(report);
  }

  const server = await serverTimings(runId);
  if (unmerged) await inDb.command("SYSTEM START MERGES session_hours");
  let worst = 0;
  let errors = 0;
  for (const report of reports) {
    const timing = server.get(report.name);
    const ms = timing?.ms ?? report.clientMs;
    const p95 = percentile(ms, 0.95);
    worst = Math.max(worst, p95);
    errors += report.errors;
    console.log(
      `${report.name.padEnd(58)} p50 ${String(percentile(ms, 0.5)).padStart(5)} ms  p95 ${String(p95).padStart(5)} ms  ` +
        `rows ${timing ? String(Math.round(timing.rows / 1e6 * 10) / 10).padStart(5) + "M" : "    ?"}  n ${ms.length}  errors ${report.errors}  result ${report.checksum}`,
    );
  }
  console.log(`METRIC worst_p95_ms=${worst} errors=${errors} timing=${server.size > 0 ? "server" : "client"} runs=${runs}`);
}

function percentile(values: readonly number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] ?? NaN);
}

/** Server-side duration and rows read of each report's timed runs; empty where query_log is off. */
async function serverTimings(runId: string): Promise<Map<string, { ms: number[]; rows: number }>> {
  const result = new Map<string, { ms: number[]; rows: number }>();
  try {
    await owner.command("SYSTEM FLUSH LOGS");
    const rows = await owner.select<{ comment: string; ms: number[]; rows: string }>(
      `SELECT log_comment AS comment, groupArray(query_duration_ms) AS ms, toString(intDiv(sum(read_rows), count())) AS rows
       FROM system.query_log
       WHERE type = 'QueryFinish' AND startsWith(log_comment, {prefix:String})
       GROUP BY log_comment`,
      new Map([["prefix", `${runId}:timed:`]]),
    );
    for (const row of rows) result.set(row.comment.slice(`${runId}:timed:`.length), { ms: row.ms.map(Number), rows: Number(row.rows) });
  } catch {
    // no system.query_log on this server: client timings stand in
  }
  return result;
}

await main();
