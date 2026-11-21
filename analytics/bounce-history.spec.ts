import { beforeAll, describe, expect, test } from "vitest";

import type { ClickHouseHttp } from "../clickhouse/index.js";
import { migrate, splitStatements } from "../clickhouse/migrate.js";
import { calendarRows } from "../edge/index.js";
import { referenceData, Seed, siteHandle } from "../test/analytics-seed.js";
import { createRoleUser, migrationFiles, roleCredentials, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import { generate, prng } from "../test/random-site.js";
import type { SiteHandle } from "../tenancy/index.js";
import { rebuildRollups } from "../workers/pipeline/calendar.js";
import { visitRollupSelect } from "../workers/pipeline/rollups.js";
import { analyticsClickHouse } from "./clickhouse.js";
import { readsSessionHours } from "./compile/reports.js";
import { type AnalyticsDeps, runQuery } from "./engine.js";
import { type ReportDefinitionInput, reportDefinitionSchema } from "./model.js";
import { planVisits } from "./plan.js";
import { evaluateReference } from "./reference.js";
import { resolveQuery } from "./resolve.js";

/**
 * 0020_bounce.sql on a database that already holds visits: the history it copies and the visits that
 * arrive after it answer the bounce rate the oracle does, from session_hours and from the rollups,
 * for a site on events_v2 and for one still on the old events table.
 */
const SITE = 46;
const UNMOVED = 47;
const NOW = new Date("2026-11-05T04:00:00Z");
const CLIENT_COLUMNS = ["session_browser", "session_os", "session_device"];
const BOUNCE = splitStatements(migrationFiles().find((file) => file.id === "0020_bounce")!.sql);

let ch: TestClickHouse;
let pipeline: ClickHouseHttp;
let deps: AnalyticsDeps;
let ready: SiteHandle;

async function writeUnmoved(seed: Seed): Promise<void> {
  await ch.owner.insert("events", seed.rows(), { settings: { date_time_input_format: "best_effort" } });
}

beforeAll(async () => {
  ch = await testClickHouse({ through: "0019_tracking_links" });
  // Today's pipeline writes the client columns 0021 adds; the tables it writes and reads take them early (0021 adds them IF NOT EXISTS).
  for (const table of ["events", "events_v2", "recent_browser_events"]) {
    await ch.owner.command(`ALTER TABLE ${table} ${CLIENT_COLUMNS.map((column) => `ADD COLUMN IF NOT EXISTS ${column} LowCardinality(String)`).join(", ")}`);
  }
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await ch.owner.insert("site_calendars", calendarRows(SITE, { timezone: "Asia/Taipei", gen: 1 }, new Date(Date.now() - 60 * 60_000)));
  await ch.owner.command("SYSTEM RELOAD DICTIONARY site_calendar_dict");
  const history = new Seed(SITE);
  generate(history, prng(20261116));
  await history.write(pipeline);
  const unmoved = new Seed(UNMOVED);
  unmoved.visit({ who: "u-1", at: "2026-10-02T10:00:00+08:00" });
  unmoved.visit({ who: "u-2", at: "2026-10-02T23:58:00+08:00", events: [{ path: "/" }, { path: "/pricing", after: 5 }] });
  unmoved.visit({ who: "u-3", at: "2026-10-04T09:00:00+08:00", channel: "Email" });
  await writeUnmoved(unmoved);

  await migrate(ch.owner, migrationFiles(), ch.database);

  const late = new Seed(SITE);
  late.visit({ who: "late-1", at: "2026-10-20T10:00:00+08:00", channel: "Email" });
  late.visit({ who: "late-2", at: "2026-10-20T11:00:00+08:00", events: [{ path: "/" }, { name: "signup", after: 2 }] });
  await late.write(pipeline);
  const lateUnmoved = new Seed(UNMOVED);
  lateUnmoved.visit({ who: "u-4", at: "2026-10-05T09:00:00+08:00", events: [{ path: "/" }, { path: "/blog/a", after: 1 }] });
  lateUnmoved.visit({ who: "u-5", at: "2026-10-05T10:00:00+08:00" });
  await writeUnmoved(lateUnmoved);

  await rebuildRollups(pipeline, new Date(Date.now() + 10 * 60_000));
  const [built] = await ch.owner.select<{ build: number }>(`SELECT min(build) AS build FROM rollup_builds FINAL WHERE site_id = ${SITE} AND completed_at IS NOT NULL`, new Map());
  const [extent] = await ch.owner.select<{ first: string }>(
    `SELECT formatDateTime(min(first_event_at), '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS first FROM site_extents WHERE site_id = ${SITE}`,
    new Map(),
  );
  ready = siteHandle(SITE, "Asia/Taipei", "TWD", {
    history: { firstEventAt: new Date(extent!.first.replace(/(\.\d{3})\d*Z$/, "$1Z")), retentionDays: 1125 },
    rollups: { ready: true, gen: 1, build: Number(built!.build), timezone: "Asia/Taipei" },
  });
  const analytics = analyticsClickHouse(roleCredentials(ch, "tallyo_analytics"));
  deps = { clickhouse: { run: (query, options) => analytics.run(query, { ...options, cacheSeconds: 0 }) }, goals: async () => [], now: () => NOW };
}, 120_000);

const VISITS = ["visitors", "sessions", "pageviews", "bounce_rate"] as const;
const AUTUMN = { from: "2026-09-01", to: "2026-10-31" } as const;
const LONG: readonly ReportDefinitionInput[] = [
  { range: { preset: "all_time" }, report: { kind: "trend", interval: "month", metrics: [...VISITS] } },
  { range: { preset: "all_time" }, report: { kind: "trend", interval: "day", metrics: [...VISITS] } },
  { range: { from: "2026-07-20", to: "2026-11-04" }, report: { kind: "ranking", dimension: "channel", metrics: [...VISITS] } },
  { range: { from: "2026-07-20", to: "2026-11-04" }, report: { kind: "ranking", dimension: "landing_page", metrics: [...VISITS] } },
];
const RECENT: readonly ReportDefinitionInput[] = [
  { range: AUTUMN, report: { kind: "trend", interval: "day", metrics: [...VISITS] } },
  { range: AUTUMN, report: { kind: "ranking", dimension: "channel", metrics: [...VISITS] } },
  { range: AUTUMN, attribution: "first_touch", report: { kind: "ranking", dimension: "channel", metrics: [...VISITS] } },
  { range: { from: "2026-10-19", to: "2026-10-20" }, report: { kind: "trend", interval: "hour", metrics: [...VISITS] } },
];
/** Reports whose rows are the events: a page ranking, a hostname filter, the events metric. */
const RECENT_EVENTS: readonly ReportDefinitionInput[] = [
  { range: AUTUMN, report: { kind: "ranking", dimension: "page", metrics: [...VISITS] } },
  { range: AUTUMN, filters: [{ dimension: "hostname", op: "is_not", values: ["blog.example.com"] }], report: { kind: "trend", interval: "week", metrics: [...VISITS, "events"] } },
];

async function equalsOracle(site: SiteHandle, inputs: readonly ReportDefinitionInput[], from: "rollups" | "session_hours" | "events"): Promise<void> {
  const data = await referenceData(ch.owner, { chId: site.chId, timezone: "Asia/Taipei", currency: "TWD" }, new Map(), []);
  for (const input of inputs) {
    const definition = reportDefinitionSchema.parse(input);
    const resolved = resolveQuery(site, definition, new Map(), NOW);
    if (from === "rollups") expect(planVisits(resolved).source, JSON.stringify(input)).toBe("rollups");
    else expect(readsSessionHours(resolved), JSON.stringify(input)).toBe(from === "session_hours");
    const { meta: _, ...actual } = (await runQuery(deps, site, definition)) as unknown as { meta: unknown };
    const { meta: __, ...expected } = evaluateReference(data, definition, NOW) as unknown as { meta: unknown };
    expect(actual, JSON.stringify(input)).toEqual(expected);
  }
}

/** Some 20 reports, each against the oracle: seconds alone, and past the default timeout beside the rest of the suite. */
const EVERY_REPORT_TIMEOUT = 120_000;

/** A recent window reads rows whether or not the site's rollups are ready. */
async function everyReport(): Promise<void> {
  await equalsOracle(ready, LONG, "rollups");
  for (const site of [ready, siteHandle(SITE), siteHandle(UNMOVED)]) {
    await equalsOracle(site, RECENT, "session_hours");
    await equalsOracle(site, RECENT_EVENTS, "events");
  }
}

describe("the bounce rate of visits stored before 0020", () => {
  test("some of the history bounced and some did not", async () => {
    const [sessions] = await ch.owner.select<{ sessions: string; continued: string }>(
      `SELECT toString(uniqExact(session_id)) AS sessions, toString(uniqExactIf(session_id, is_session_entry = 0)) AS continued FROM events_v2 WHERE site_id = ${SITE}`,
      new Map(),
    );
    expect(Number(sessions!.continued)).toBeGreaterThan(50);
    expect(Number(sessions!.sessions) - Number(sessions!.continued)).toBeGreaterThan(20);
  });

  test("the continued slice holds what a build of the same rows writes", async () => {
    const slice = (from: string) =>
      ch.owner.select<Record<string, unknown>>(
        `SELECT toString(tier) AS tier, toString(bucket) AS bucket, arraySort(bitmapToArray(groupBitmapMergeState(sessions))) AS sessions
         FROM (${from}) WHERE dim = 'continued' GROUP BY tier, bucket ORDER BY tier, bucket`,
        new Map(),
      );
    const stored = await slice(`SELECT * FROM visit_rollups WHERE site_id = ${SITE} AND tz_gen = 1 AND build = 0`);
    expect(stored.length).toBeGreaterThan(50);
    expect(stored).toEqual(await slice(visitRollupSelect({ build: 7, fold: false, where: `site_id = ${SITE}` })));
  });

  test("equals the oracle from the rollups, session_hours and the events, on events_v2 and on the old events table", async () => {
    await everyReport();
  }, EVERY_REPORT_TIMEOUT);

  test("copying the history again changes nothing", async () => {
    for (const statement of BOUNCE) await ch.owner.command(statement);
    await everyReport();
  }, EVERY_REPORT_TIMEOUT);
});
