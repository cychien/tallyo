import { beforeAll, describe, expect, test } from "vitest";

import { analyticsClickHouse } from "../../analytics/clickhouse.js";
import { type AnalyticsDeps, runQuery } from "../../analytics/engine.js";
import { reportDefinitionSchema } from "../../analytics/model.js";
import type { ClickHouseHttp } from "../../clickhouse/index.js";
import { calendarRows } from "../../edge/index.js";
import type { IngestEnvelope, TrackedEvent } from "../../ingest/index.js";
import { type FxRate, Seed, siteHandle, writeFxRates } from "../../test/analytics-seed.js";
import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../../test/clickhouse.js";
import { numberHistory, stageMonth } from "./backfill.js";
import { writeEnvelopes } from "./consumer.js";
import { squash } from "./squash.js";

let ch: TestClickHouse;
let pipeline: ClickHouseHttp;
let deps: AnalyticsDeps;
const FX: FxRate[] = [
  { day: "2026-01-01", currency: "USD", perUsd: 1 },
  { day: "2026-01-01", currency: "TWD", perUsd: 32 },
];

beforeAll(async () => {
  ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, FX);
  const analytics = analyticsClickHouse(roleCredentials(ch, "tallyo_analytics"));
  deps = { clickhouse: { run: (query, options) => analytics.run(query, { ...options, cacheSeconds: 0 }) }, goals: async () => [], now: () => new Date("2026-11-05T04:00:00Z") };
}, 60_000);

async function rows<T>(text: string): Promise<readonly T[]> {
  return ch.owner.select<T>(text, new Map());
}

async function publishCalendar(chId: number, timezone: string, gen = 1): Promise<void> {
  await ch.owner.insert("site_calendars", calendarRows(chId, { timezone, gen }, new Date()));
  await ch.owner.command("SYSTEM RELOAD DICTIONARY site_calendar_dict");
}

describe("events_v2 stamps the site calendar at insert", () => {
  test("local_day and tz_gen follow the published calendar across DST and 45-minute zones; a site without one reads UTC", async () => {
    await publishCalendar(201, "America/New_York");
    await publishCalendar(202, "Asia/Kathmandu", 3);
    const seed = (site: number) => {
      const s = new Seed(site);
      for (const at of ["2026-03-08T04:59:00Z", "2026-03-08T05:00:00Z", "2026-11-02T04:59:00Z", "2026-11-02T05:00:00Z", "2026-10-09T18:14:00Z", "2026-10-09T18:15:00Z"]) {
        s.visit({ who: `v-${at}`, at });
      }
      return s;
    };
    for (const site of [201, 202, 203]) await seed(site).write(pipeline);
    const stamped = await rows<{ site_id: number; ts: string; day: string; gen: number }>(
      "SELECT site_id, formatDateTime(timestamp, '%Y-%m-%dT%H:%i:%SZ', 'UTC') AS ts, toString(local_day) AS day, tz_gen AS gen FROM events_v2 WHERE site_id IN (201, 202, 203) ORDER BY site_id, timestamp",
    );
    const by = (site: number) => stamped.filter((row) => row.site_id === site).map((row) => [row.ts, row.day, row.gen]);
    expect(by(201)).toEqual([
      ["2026-03-08T04:59:00Z", "2026-03-07", 1],
      ["2026-03-08T05:00:00Z", "2026-03-08", 1],
      ["2026-10-09T18:14:00Z", "2026-10-09", 1],
      ["2026-10-09T18:15:00Z", "2026-10-09", 1],
      ["2026-11-02T04:59:00Z", "2026-11-01", 1],
      ["2026-11-02T05:00:00Z", "2026-11-02", 1],
    ]);
    expect(by(202).slice(2, 4)).toEqual([
      ["2026-10-09T18:14:00Z", "2026-10-09", 3],
      ["2026-10-09T18:15:00Z", "2026-10-10", 3],
    ]);
    expect(by(203).slice(2, 4)).toEqual([
      ["2026-10-09T18:14:00Z", "2026-10-09", 0],
      ["2026-10-09T18:15:00Z", "2026-10-09", 0],
    ]);
  });
});

let counter = 0;
const uuid = () => `0190f1c2-0000-7000-8000-${(++counter).toString(16).padStart(12, "0")}`;

function pageview(site: number, distinctId: string, session: string, at: string, options: { entry?: boolean; channel?: "Direct" | "Paid Search" | "Email"; country?: string } = {}): IngestEnvelope {
  const event: TrackedEvent = {
    kind: "track",
    eventId: uuid(),
    name: "$pageview",
    timestamp: at,
    distinctId,
    session: {
      id: session,
      isEntry: options.entry ?? false,
      channel: options.channel ?? "Direct",
      referrerDomain: "",
      utm: { source: "", medium: "", campaign: "", content: "", term: "" },
      keyword: "",
      landingPage: "/",
    },
    hostname: "shop.example.com",
    path: "/",
    properties: {},
  };
  return { v: 1, site: { chId: site, currency: "TWD" }, receivedAt: at, source: "browser", geo: { country: options.country ?? "TW", region: "", city: "" }, events: [event] };
}

describe("dense numbers", () => {
  test("persons and sessions are numbered from 1 in arrival order, a redelivery reuses them, and each writer has its own namespace", async () => {
    const site = 211;
    const s1 = uuid();
    const s2 = uuid();
    const s3 = uuid();
    const batch = [pageview(site, "a", s1, "2026-10-01T00:00:00Z", { entry: true }), pageview(site, "b", s2, "2026-10-01T00:01:00Z", { entry: true }), pageview(site, "a", s1, "2026-10-01T00:02:00Z", { country: "JP" })];
    await writeEnvelopes(pipeline, batch, { target: "events_v2", writer: "live" });
    await writeEnvelopes(pipeline, [...batch, pageview(site, "a", s3, "2026-10-02T00:00:00Z", { entry: true })], { target: "events_v2", writer: "live" });
    await writeEnvelopes(pipeline, [pageview(site, "c", uuid(), "2026-10-03T00:00:00Z", { entry: true })], { target: "events_v2", writer: "maintenance" });
    expect(
      await rows(`SELECT distinct_id, visitor_no, session_no, geo_mixed FROM events_v2 WHERE site_id = ${site} ORDER BY timestamp`),
    ).toEqual([
      { distinct_id: "a", visitor_no: 1, session_no: 1, geo_mixed: 1 },
      { distinct_id: "b", visitor_no: 2, session_no: 2, geo_mixed: 0 },
      { distinct_id: "a", visitor_no: 1, session_no: 1, geo_mixed: 1 },
      { distinct_id: "a", visitor_no: 1, session_no: 3, geo_mixed: 0 },
      { distinct_id: "c", visitor_no: 2 * 2 ** 30 + 1, session_no: 2 * 2 ** 30 + 1, geo_mixed: 0 },
    ]);
  });

  test("a session's number outlives its start by the queue's 21 days: a late row weeks later keeps it", async () => {
    const site = 213;
    const session = uuid();
    await writeEnvelopes(pipeline, [pageview(site, "slow", session, "2026-06-01T00:00:00Z", { entry: true })], { target: "events_v2", writer: "live" });
    await ch.owner.command("OPTIMIZE TABLE session_numbers FINAL");
    await writeEnvelopes(pipeline, [pageview(site, "slow", session, "2026-06-01T00:10:00Z")], { target: "events_v2", writer: "live" });
    expect(await rows(`SELECT DISTINCT session_no FROM events_v2 WHERE site_id = ${site}`)).toEqual([{ session_no: 1 }]);
  });

  test("two writers numbering one key at once both keep their numbers, and the larger becomes an alias of the smaller", async () => {
    const site = 212;
    const session = uuid();
    // The maintenance writer numbers the same new person and session between the live writer's lookup and its verify.
    const racing: ClickHouseHttp = {
      ...pipeline,
      insert: async (table, rows, options) => {
        if (table === "events_v2") {
          await pipeline.insert("visitor_numbers", [{ site_id: site, person_key: "racer", no: 2 * 2 ** 30 + 7, nos: [2 * 2 ** 30 + 7], created_at: "2026-10-01 00:00:00.000" }]);
          await pipeline.insert("session_numbers", [{ site_id: site, session_id: session, no: 2 * 2 ** 30 + 9, nos: [2 * 2 ** 30 + 9], geos: [], first_ts: "2026-10-01 00:00:00.000", created_at: "2026-10-01 00:00:00" }]);
        }
        return pipeline.insert(table, rows, options);
      },
    };
    await writeEnvelopes(racing, [pageview(site, "racer", session, "2026-10-01T00:00:00Z", { entry: true })], { target: "events_v2", writer: "live" });
    expect(await rows(`SELECT toString(kind) AS kind, from_no, to_no FROM number_aliases FINAL WHERE site_id = ${site} ORDER BY kind`)).toEqual([
      { kind: "session", from_no: 2 * 2 ** 30 + 9, to_no: 1 },
      { kind: "visitor", from_no: 2 * 2 ** 30 + 7, to_no: 1 },
    ]);
    await writeEnvelopes(pipeline, [pageview(site, "racer", session, "2026-10-01T00:05:00Z")], { target: "events_v2", writer: "maintenance" });
    expect(await rows(`SELECT DISTINCT visitor_no, session_no FROM events_v2 WHERE site_id = ${site}`)).toEqual([{ visitor_no: 1, session_no: 1 }]);
  });
});

/** The oracle's last non-Direct touch of every row, over the final identity map, as `analytics/reference.ts` touchOf picks it. */
async function oracleTouches(site: number): Promise<Map<string, string>> {
  const events = await rows<{ event_id: string; distinct_id: string; ts: string; entry: number; channel: string; source: string }>(
    `SELECT toString(event_id) AS event_id, distinct_id, formatDateTime(timestamp, '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS ts, is_session_entry AS entry,
       toString(session_entry_channel) AS channel, toString(source) AS source FROM events_v2 WHERE site_id = ${site}`,
  );
  const links = await rows<{ distinct_id: string; key: string }>(
    `SELECT distinct_id, argMax(person_key, version) AS key FROM person_overrides WHERE site_id = ${site} GROUP BY distinct_id`,
  );
  const person = new Map(links.map((link) => [link.distinct_id, link.key]));
  const sorted = events
    .map((event) => ({ ...event, pid: person.get(event.distinct_id) ?? event.distinct_id, at: Date.parse(event.ts) }))
    .sort((a, b) => a.at - b.at || a.event_id.localeCompare(b.event_id));
  const result = new Map<string, string>();
  for (const event of sorted) {
    let found: (typeof sorted)[number] | undefined;
    for (const touch of sorted) if (touch.pid === event.pid && touch.entry === 1 && touch.channel !== "Direct" && touch.at <= event.at) found = touch;
    result.set(event.event_id, found ? `${found.channel}@${event.at - found.at}` : "none");
  }
  return result;
}

async function stampedTouches(site: number): Promise<Map<string, string>> {
  const stamped = await rows<{ event_id: string; kind: string; age: string; channel: string; own: string }>(
    `SELECT toString(event_id) AS event_id, toString(touch_kind) AS kind, toString(touch_age_ms) AS age, toString(touch_channel) AS channel,
       toString(session_entry_channel) AS own FROM events_v2 WHERE site_id = ${site}`,
  );
  return new Map(stamped.map((row) => [row.event_id, row.kind === "none" ? "none" : `${row.kind === "same" ? row.own : row.channel}@${row.age}`]));
}

describe("touch stamps", () => {
  test("every row carries its person's latest non-Direct entry, across devices and batches; after a merge and a late entry the squash restamps them to the oracle's", async () => {
    const site = 221;
    const seed = new Seed(site);
    seed.visit({ who: "phone", at: "2026-09-01T10:00:00Z", channel: "Paid Search", referrer: "google.com", events: [{ path: "/" }, { path: "/pricing" }] });
    seed.visit({ who: "phone", at: "2026-09-20T10:00:00Z", events: [{ path: "/" }] });
    seed.visit({ who: "laptop", at: "2026-09-10T10:00:00Z", channel: "Email", events: [{ path: "/" }] });
    seed.visit({ who: "laptop", at: "2026-09-25T10:00:00Z", events: [{ path: "/" }, { name: "signup" }] });
    seed.visit({ who: "tablet", at: "2026-09-02T10:00:00Z", events: [{ path: "/" }] });
    await seed.write(pipeline);
    expect(await stampedTouches(site)).toEqual(await oracleTouches(site));

    // The laptop identifies as the phone's user: until the squash, the laptop's rows miss the phone's touches.
    const merge = new Seed(site);
    merge.identify("phone", "user-1", "2026-09-26T10:00:00Z");
    merge.identify("laptop", "user-1", "2026-09-26T10:05:00Z");
    // A late entry for the tablet, earlier than its stored rows.
    merge.visit({ who: "tablet", at: "2026-09-01T09:00:00Z", channel: "Paid Search", referrer: "google.com", events: [{ path: "/" }] });
    await merge.write(pipeline);
    expect(await stampedTouches(site)).not.toEqual(await oracleTouches(site));
    const pending = await rows<{ n: string }>(`SELECT count() AS n FROM credit_pending WHERE site_id = ${site}`);
    expect(Number(pending[0]!.n)).toBeGreaterThan(0);

    const report = await squash(pipeline, new Date(Date.now() + 60 * 60_000));
    expect(report.restamped).toBeGreaterThan(0);
    expect(await stampedTouches(site)).toEqual(await oracleTouches(site));
    expect(await rows(`SELECT count() AS n FROM credit_pending WHERE site_id = ${site}`)).toEqual([{ n: "0" }]);
    const merged = await rows<{ numbers: string }>(`SELECT toString(uniqExact(visitor_no)) AS numbers FROM events_v2 WHERE site_id = ${site} AND distinct_id IN ('phone', 'laptop')`);
    expect(merged).toEqual([{ numbers: "1" }]);
  });
});

describe("AT12: across the move to events_v2 every event is stored, billed and reported exactly once", () => {
  const BEFORE = { target: "events", writer: "live" } as const;
  const AFTER = { target: "events_v2", writer: "live" } as const;

  test("a payload resent after the switch is stored once", async () => {
    const site = 231;
    const envelope = pageview(site, "resend", uuid(), "2026-10-20T00:00:00Z", { entry: true });
    await writeEnvelopes(pipeline, [envelope], BEFORE);
    const written = await writeEnvelopes(pipeline, [envelope], AFTER);
    expect(written).toMatchObject({ events: 0, duplicates: 1 });
    expect(await rows(`SELECT (SELECT count() FROM events WHERE site_id = ${site}) AS old, (SELECT count() FROM events_v2 WHERE site_id = ${site}) AS new`)).toEqual([{ old: "1", new: "0" }]);
  });

  test("a server event after the switch inherits the browser session written before it", async () => {
    const site = 232;
    const session = uuid();
    await writeEnvelopes(pipeline, [pageview(site, "buyer", session, "2026-10-20T00:00:00Z", { entry: true, channel: "Email" })], BEFORE);
    const payment: TrackedEvent = {
      kind: "track",
      eventId: uuid(),
      name: "purchase",
      timestamp: "2026-10-20T01:00:00Z",
      distinctId: "buyer",
      session: { inherit: true },
      hostname: "",
      path: "",
      properties: {},
      revenue: { orderId: "X1", amount: 100, currency: "TWD" },
    };
    await writeEnvelopes(pipeline, [{ v: 1, site: { chId: site, currency: "TWD" }, receivedAt: payment.timestamp, source: "server", geo: null, events: [payment] }], AFTER);
    expect(await rows(`SELECT toString(session_id) = '${session}' AS same, toString(session_entry_channel) AS channel FROM events_v2 WHERE site_id = ${site}`)).toEqual([
      { same: 1, channel: "Email" },
    ]);
  });

  test("the billing head counts events in both tables, and moving a month changes no derived table, report or bill", async () => {
    const site = 233;
    const october = new Seed(site, "TWD", BEFORE);
    for (let i = 0; i < 6; i++) october.visit({ who: `old-${i % 3}`, at: `2026-10-0${1 + i}T10:00:00Z`, channel: i % 2 ? "Email" : "Direct", events: [{ path: "/" }, { name: "purchase", revenue: { orderId: `O${i}`, amount: 100, currency: "TWD" } }] });
    await october.write(pipeline);
    const live = new Seed(site, "TWD", AFTER);
    for (let i = 0; i < 4; i++) live.visit({ who: `new-${i}`, at: `2026-10-2${i}T10:00:00Z`, channel: "Paid Search", referrer: "google.com", events: [{ path: "/pricing" }] });
    await live.write(pipeline);

    const definition = reportDefinitionSchema.parse({ range: { from: "2026-10-01", to: "2026-10-31" }, report: { kind: "ranking", dimension: "channel", metrics: ["visitors", "sessions", "pageviews", "orders", "revenue"] } });
    const state = async () => ({
      report: await runQuery(deps, siteHandle(site), definition).then(({ meta: _, ...rest }) => rest),
      head: await rows(
        `SELECT count() AS n FROM site_events_receipt(from = toDateTime64('2026-10-01 00:00:00', 3, 'UTC'), to = toDateTime64('2026-11-01 00:00:00', 3, 'UTC')) WHERE site_id = ${site}`,
      ),
      usage: await rows(`SELECT sum(events) AS n FROM site_usage_hourly WHERE site_id = ${site}`),
      copies: await rows(
        `SELECT (SELECT count() FROM session_entries WHERE site_id = ${site}) AS entries, (SELECT sum(pageviews) FROM session_hours WHERE site_id = ${site}) AS hours,
           (SELECT count() FROM conversion_events WHERE site_id = ${site}) AS conversions, (SELECT count() FROM device_touches FINAL WHERE site_id = ${site}) AS touches,
           (SELECT count() FROM first_touch FINAL WHERE site_id = ${site}) AS first_touch`,
      ),
      visible: await rows(`SELECT count() AS n, uniqExact(event_id) AS ids FROM site_events(site_id = ${site})`),
    });
    const before = await state();
    expect(before.head).toEqual([{ n: "16" }]);
    expect(before.visible).toEqual([{ n: "16", ids: "16" }]);

    await numberHistory(pipeline, new Date());
    await stageMonth(pipeline, "202610");
    await pipeline.command("ALTER TABLE events_v2 ATTACH PARTITION ID '202610' FROM events_v2_staging");
    expect(await state()).toEqual(before);
    await pipeline.insert("events_migration", [{ partition_id: "202610", done: 1, at: "2026-11-01 00:00:00.000" }]);
    expect(await state()).toEqual(before);
    await pipeline.command("ALTER TABLE events DROP PARTITION ID '202610'");
    expect(await state()).toEqual(before);
    // The moved rows carry numbers and the oracle's touches, as the consumer would have written them.
    expect(await rows(`SELECT countIf(visitor_no = 0) AS unnumbered, countIf(session_no = 0) AS sessionless FROM events_v2 WHERE site_id = ${site}`)).toEqual([{ unnumbered: "0", sessionless: "0" }]);
    expect(await stampedTouches(site)).toEqual(await oracleTouches(site));
  });
});
