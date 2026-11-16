import { beforeAll, describe, expect, test } from "vitest";

import { analyticsClickHouse } from "../../analytics/clickhouse.js";
import { type AnalyticsDeps, runQuery } from "../../analytics/engine.js";
import { type ReportDefinitionInput, reportDefinitionSchema } from "../../analytics/model.js";
import { evaluateReference } from "../../analytics/reference.js";
import type { ClickHouseHttp } from "../../clickhouse/index.js";
import { calendarRows } from "../../edge/index.js";
import { type FxRate, referenceData, Seed, siteHandle, writeFxRates } from "../../test/analytics-seed.js";
import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../../test/clickhouse.js";
import { moveHistory, stageMonth } from "./backfill.js";

const SITES = [241, 242] as const;
const NOW = new Date("2026-11-05T04:00:00Z");
const OLD = { target: "events", writer: "live" } as const;
const LIVE = { target: "events_v2", writer: "live" } as const;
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
  for (const site of SITES) await ch.owner.insert("site_calendars", calendarRows(site, { timezone: "Asia/Taipei", gen: 1 }, new Date(Date.now() - 60 * 60_000)));
  await ch.owner.command("SYSTEM RELOAD DICTIONARY site_calendar_dict");
  for (const site of SITES) {
    const history = new Seed(site, "TWD", OLD);
    for (let i = 0; i < 24; i++) {
      const month = ["08", "09", "10"][i % 3];
      history.visit({
        who: `p-${i % 7}`,
        at: `2026-${month}-${String(1 + (i % 27)).padStart(2, "0")}T0${i % 10}:15:00Z`,
        channel: ["Email", "Paid Search", "Direct"][i % 3] as never,
        ...(i % 3 === 1 ? { referrer: "google.com" } : {}),
        events: [{ path: i % 2 ? "/pricing" : "/" }, ...(i % 4 === 0 ? [{ name: "purchase", revenue: { orderId: `H${site}-${i % 9}`, amount: 100 + i, currency: "TWD" as const } }] : [])],
      });
    }
    history.identify("p-1", `user-${site}`, "2026-09-12T10:00:00Z");
    await history.write(pipeline);
  }
  const analytics = analyticsClickHouse(roleCredentials(ch, "tallyo_analytics"));
  deps = { clickhouse: { run: (query, options) => analytics.run(query, { ...options, cacheSeconds: 0 }) }, goals: async () => [], now: () => NOW };
}, 120_000);

const CASES: readonly ReportDefinitionInput[] = [
  { range: { from: "2026-08-01", to: "2026-11-04" }, report: { kind: "trend", interval: "month", metrics: ["visitors", "sessions", "pageviews", "bounce_rate", "orders", "revenue"] } },
  { range: { from: "2026-08-01", to: "2026-11-04" }, report: { kind: "ranking", dimension: "channel", metrics: ["visitors", "bounce_rate", "orders", "revenue"] } },
  { range: { from: "2026-08-01", to: "2026-11-04" }, report: { kind: "funnel", steps: [{ match: { kind: "pageview", path: "/pricing" } }, { match: { kind: "event", event: "purchase" } }] } },
];

async function rows<T>(text: string): Promise<readonly T[]> {
  return ch.owner.select<T>(text, new Map());
}

/** Every report equals the oracle, the billing head counts each event once, and no event shows twice. */
async function exactEverywhere(): Promise<void> {
  for (const site of SITES) {
    const data = await referenceData(ch.owner, { chId: site, timezone: "Asia/Taipei", currency: "TWD" }, new Map(), FX);
    for (const input of CASES) {
      const definition = reportDefinitionSchema.parse(input);
      const { meta: _, ...actual } = (await runQuery(deps, siteHandle(site), definition)) as unknown as { meta: unknown };
      const { meta: __, ...expected } = evaluateReference(data, definition, NOW) as unknown as { meta: unknown };
      expect(actual, `${site} ${JSON.stringify(input)}`).toEqual(expected);
    }
    const [visible] = await rows<{ n: string; ids: string }>(`SELECT toString(count()) AS n, toString(uniqExact(event_id)) AS ids FROM site_events(site_id = ${site})`);
    expect(visible!.n).toBe(visible!.ids);
    const [head] = await rows<{ n: string }>(
      `SELECT toString(count()) AS n FROM site_events_receipt(from = toDateTime64('2026-01-01 00:00:00', 3, 'UTC'), to = toDateTime64('2027-01-01 00:00:00', 3, 'UTC')) WHERE site_id = ${site}`,
    );
    expect(head!.n).toBe(visible!.n);
  }
}

describe("AT11: history moves into events_v2 without stopping collection or reports, and reports equal before and after", { timeout: 300_000 }, () => {
  test("it refuses to start while the old table still takes rows", async () => {
    await exactEverywhere();
    await expect(moveHistory(ch.owner, new Date())).rejects.toThrow(/switch the consumer to events_v2/);
  });

  test("it moves a month at a time while collection writes events_v2, exact at every step, past a run that crashed after its attach", async () => {
    const live = new Seed(SITES[0], "TWD", LIVE);
    live.visit({ who: "p-2", at: "2026-11-03T10:00:00Z", channel: "Email", events: [{ path: "/pricing" }, { name: "purchase", revenue: { orderId: "L1", amount: 50, currency: "TWD" } }] });
    await live.write(pipeline);
    await stageMonth(ch.owner, "202608");
    await ch.owner.command("ALTER TABLE events_v2 ATTACH PARTITION ID '202608' FROM events_v2_staging");
    await exactEverywhere();
    const later = new Date(Date.now() + 60 * 60_000);
    expect(await moveHistory(ch.owner, later, { months: 1 })).toEqual({ moved: ["202608"], left: 2 });
    await exactEverywhere();
    expect(await moveHistory(ch.owner, later)).toEqual({ moved: ["202609", "202610"], left: 0 });
    await exactEverywhere();
    expect(await rows(`SELECT toString(count()) AS n FROM events`)).toEqual([{ n: "0" }]);
    expect(await rows(`SELECT countIf(visitor_no = 0) AS unnumbered, countIf(session_no = 0) AS sessionless FROM events_v2`)).toEqual([{ unnumbered: "0", sessionless: "0" }]);
    expect(await moveHistory(ch.owner, later)).toEqual({ moved: [], left: 0 });
  });
});
