import { beforeAll, describe, expect, test } from "vitest";

import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import { Seed, siteHandle, writeFxRates } from "../test/analytics-seed.js";
import type { ClickHouseHttp } from "../clickhouse/index.js";
import { squash } from "../workers/pipeline/squash.js";
import { analyticsClickHouse } from "./clickhouse.js";
import { readsSessionHours } from "./compile/reports.js";
import { type AnalyticsDeps, runQuery } from "./engine.js";
import { type ReportDefinitionInput, reportDefinitionSchema } from "./model.js";
import { resolveQuery } from "./resolve.js";

/**
 * Visit metrics from session_hours equal visit metrics from the events: each report runs as is
 * (session_hours) and with a filter that keeps every session but needs the events (hostname), and
 * both must give the same literal answer, before and after the squash folds the pending merges.
 */
const SITE = 43;
const NOW = new Date("2026-10-31T04:00:00Z");
const OCTOBER = { from: "2026-10-01", to: "2026-10-31" } as const;
const KHH = { country: "TW", region: "TW-KHH", city: "Kaohsiung" };
const EVERY_SESSION = { dimension: "hostname", op: "is_not", values: ["none.example"] } as const;

let ch: TestClickHouse;
let pipeline: ClickHouseHttp;
let deps: AnalyticsDeps;

beforeAll(async () => {
  ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, [{ day: "2026-01-01", currency: "TWD", perUsd: 32 }]);
  const early = new Seed(SITE);
  // Starts on the last minutes of September: only its October hour is in the window.
  early.visit({ who: "edge", at: "2026-09-30T23:58:00+08:00", events: [{ path: "/" }, { path: "/a", after: 4 }] });
  // Spans local midnight: two days, one session each.
  early.visit({ who: "night", at: "2026-10-05T23:50:00+08:00", channel: "Email", events: [{ path: "/" }, { path: "/pricing", after: 5 }, { path: "/checkout", after: 15 }] });
  const paid = { channel: "Paid Search", referrer: "google.com", landing: "/" } as const;
  const session = early.visit({ who: "m-anon", at: "2026-10-07T10:00:00+08:00", ...paid, events: [{ path: "/" }, { path: "/pricing", after: 1 }] });
  early.visit({ who: "d-phone", at: "2026-10-10T09:00:00+08:00", channel: "Organic Social", referrer: "line.me", geo: KHH });
  early.visit({ who: "d-laptop", at: "2026-10-12T20:00:00+08:00" });
  // Moves from Taipei to Kaohsiung within the session: a city filter keeps the whole session.
  early.visit({ who: "g-1", at: "2026-10-15T11:00:00+08:00", events: [{ path: "/" }, { name: "purchase", after: 10, geo: KHH, revenue: { orderId: "H2", amount: 500, currency: "TWD" } }] });
  await early.write(pipeline);
  // A later batch links the ids, so the rows above keep their pre-merge persons until the squash.
  const late = new Seed(SITE);
  // Identifies mid-session: the session's rows carry two distinct ids of one person; a server
  // purchase inherits the session under the user id.
  late.identify("m-anon", "mia", "2026-10-07T10:02:00+08:00");
  late.visit({ who: "mia", anon: "m-anon", session, at: "2026-10-07T10:03:00+08:00", ...paid, events: [{ path: "/checkout" }, { name: "signup", after: 1 }] });
  late.serverEvent("mia", "2026-10-07T12:00:00+08:00", { name: "purchase", revenue: { orderId: "H1", amount: 990, currency: "TWD" } });
  // Two devices merged into one person.
  late.identify("d-phone", "dan", "2026-10-10T09:05:00+08:00");
  late.identify("d-laptop", "dan", "2026-10-12T20:05:00+08:00");
  await late.write(pipeline);
  const analytics = analyticsClickHouse(roleCredentials(ch, "tallyo_analytics"));
  // Uncached, or the answers after the squash would be the cached ones from before it.
  deps = { clickhouse: { run: (query, options) => analytics.run(query, { ...options, cacheSeconds: 0 }) }, goals: async () => [], now: () => NOW };
}, 60_000);

/** The report from session_hours, after checking the events give the same answer. */
async function visits(input: ReportDefinitionInput) {
  const definition = reportDefinitionSchema.parse(input);
  const fromEvents = reportDefinitionSchema.parse({ ...input, filters: [...(input.filters ?? []), EVERY_SESSION] });
  const site = siteHandle(SITE);
  expect(readsSessionHours(resolveQuery(site, definition, new Map(), NOW))).toBe(true);
  expect(readsSessionHours(resolveQuery(site, fromEvents, new Map(), NOW))).toBe(false);
  const [hourly, events] = await Promise.all([runQuery(deps, site, definition), runQuery(deps, site, fromEvents)]);
  expect(hourly).toEqual(events);
  return hourly;
}

const DAILY: ReportDefinitionInput = { range: OCTOBER, report: { kind: "trend", interval: "day", metrics: ["visitors", "sessions", "pageviews", "bounce_rate", "revenue"] } };
const BY_CITY: ReportDefinitionInput = { range: OCTOBER, report: { kind: "ranking", dimension: "city", metrics: ["visitors", "sessions", "pageviews", "bounce_rate"] } };
const IN_KAOHSIUNG: ReportDefinitionInput = { range: OCTOBER, filters: [{ dimension: "city", op: "is", values: ["Kaohsiung"] }], report: { kind: "trend", interval: "month", metrics: ["visitors", "sessions", "pageviews", "bounce_rate"] } };
const WEEKLY_FIRST_TOUCH: ReportDefinitionInput = { range: OCTOBER, attribution: "first_touch", report: { kind: "trend", interval: "week", metrics: ["visitors", "sessions", "pageviews", "bounce_rate"] } };

async function answers() {
  const daily = await visits(DAILY);
  if (daily.kind !== "trend") throw new Error("expected a trend");
  const city = await visits(BY_CITY);
  const kaohsiung = await visits(IN_KAOHSIUNG);
  const weekly = await visits(WEEKLY_FIRST_TOUCH);
  return {
    totals: daily.totals,
    days: daily.series.filter((bucket) => bucket.values.sessions !== 0),
    city: city.kind === "ranking" ? city.rows : undefined,
    kaohsiung: kaohsiung.kind === "trend" ? kaohsiung.totals : undefined,
    weeks: weekly.kind === "trend" ? weekly.series : undefined,
  };
}

// Bounced: the two single-pageview visits (d-phone on the 10th, d-laptop on the 12th). The edge visit's
// October row is no entry, the night visit continues past midnight, and the others hold a second event.
const EXPECTED = {
  totals: { visitors: 5, sessions: 6, pageviews: 10, bounce_rate: 2 / 6, revenue: 1490 },
  days: [
    { start: "2026-10-01", values: { visitors: 1, sessions: 1, pageviews: 1, bounce_rate: 0, revenue: 0 } },
    { start: "2026-10-05", values: { visitors: 1, sessions: 1, pageviews: 2, bounce_rate: 0, revenue: 0 } },
    { start: "2026-10-06", values: { visitors: 1, sessions: 1, pageviews: 1, bounce_rate: 0, revenue: 0 } },
    { start: "2026-10-07", values: { visitors: 1, sessions: 1, pageviews: 3, bounce_rate: 0, revenue: 990 } },
    { start: "2026-10-10", values: { visitors: 1, sessions: 1, pageviews: 1, bounce_rate: 1, revenue: 0 } },
    { start: "2026-10-12", values: { visitors: 1, sessions: 1, pageviews: 1, bounce_rate: 1, revenue: 0 } },
    { start: "2026-10-15", values: { visitors: 1, sessions: 1, pageviews: 1, bounce_rate: 0, revenue: 500 } },
  ],
  city: [
    { value: "Taipei", values: { visitors: 5, sessions: 5, pageviews: 9, bounce_rate: 1 / 5 } },
    { value: "Kaohsiung", values: { visitors: 2, sessions: 2, pageviews: 1, bounce_rate: 1 / 2 } },
  ],
  kaohsiung: { visitors: 2, sessions: 2, pageviews: 2, bounce_rate: 1 / 2 },
  weeks: [
    { start: "2026-09-28", values: { visitors: 1, sessions: 1, pageviews: 1, bounce_rate: 0 } },
    { start: "2026-10-05", values: { visitors: 3, sessions: 3, pageviews: 7, bounce_rate: 1 / 3 } },
    { start: "2026-10-12", values: { visitors: 2, sessions: 2, pageviews: 2, bounce_rate: 1 / 2 } },
    { start: "2026-10-19", values: { visitors: 0, sessions: 0, pageviews: 0, bounce_rate: null } },
    { start: "2026-10-26", values: { visitors: 0, sessions: 0, pageviews: 0, bounce_rate: null } },
  ],
};

describe("visit metrics from session_hours", () => {
  test("equal the events' across midnight, a mid-session identify, a pending merge and a geo move", async () => {
    expect(await answers()).toEqual(EXPECTED);
  });

  test("the squash rewrites session_hours like events, and the answers stay the same", async () => {
    await squash(pipeline, new Date(Date.now() + 60 * 60_000));
    const persons = (table: string) =>
      ch.owner.select<{ persons: string; dan: string }>(
        `SELECT uniqExact(person_id) AS persons, countIf(person_id = cityHash64('dan')) AS dan FROM ${table}
         WHERE site_id = ${SITE} AND distinct_id_hash IN (cityHash64('d-phone'), cityHash64('d-laptop'))`,
        new Map(),
      );
    expect(await persons("events_v2")).toEqual([{ persons: "1", dan: "2" }]);
    expect(await persons("session_hours")).toEqual([{ persons: "1", dan: "2" }]);    expect(await answers()).toEqual(EXPECTED);
  });
});
