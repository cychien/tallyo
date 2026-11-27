import { beforeAll, describe, expect, test } from "vitest";

import { createClickHouseHttp } from "../../clickhouse/index.js";
import type { IngestEnvelope, TrackedEvent } from "../../ingest/index.js";
import { createRoleUser, type TestClickHouse, testClickHouse, scoped } from "../../test/clickhouse.js";
import { consume, consumeClicks, type ConsumerDeps, LIVE_RETRY } from "./consumer.js";

let ch: TestClickHouse;
let pipeline: ConsumerDeps["ch"];
beforeAll(async () => {
  ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
}, 60_000);

let counter = 0;
const uuid = () => `0190f1c2-0000-7000-8000-${(++counter).toString(16).padStart(12, "0")}`;
const T = (minutes: number) => new Date(Date.UTC(2026, 9, 20, 2, 0, 0) + minutes * 60_000).toISOString();

interface PageOptions {
  readonly site: number;
  readonly distinctId: string;
  readonly session: string;
  readonly at: string;
  readonly name?: string;
  readonly entry?: boolean;
  readonly channel?: "Paid Search" | "Direct" | "Organic Social";
  readonly emailKey?: string;
  readonly anonId?: string;
  readonly revenue?: TrackedEvent["revenue"];
  readonly id?: string;
  readonly path?: string;
  readonly title?: string;
}

function track(o: PageOptions): TrackedEvent {
  return {
    kind: "track",
    eventId: o.id ?? uuid(),
    name: o.name ?? "$pageview",
    timestamp: o.at,
    distinctId: o.distinctId,
    session: {
      id: o.session,
      isEntry: o.entry ?? false,
      channel: o.channel ?? "Paid Search",
      referrerDomain: o.channel === "Direct" ? "" : "google.com.tw",
      utm: { source: "", medium: "", campaign: "", content: "", term: "" },
      keyword: "",
      landingPage: "/pricing",
      client: { browser: "Safari", os: "iOS", device: "Mobile" },
    },
    hostname: "shop.example.com",
    path: o.path ?? "/pricing",
    title: o.title,
    properties: { plan: "pro" },
    emailKey: o.emailKey,
    anonId: o.anonId,
    revenue: o.revenue,
  };
}

function envelope(site: number, events: IngestEnvelope["events"], source: "browser" | "server" = "browser"): IngestEnvelope {
  return {
    v: 1,
    site: { chId: site, currency: "TWD" },
    receivedAt: events[0]?.timestamp ?? T(0),
    source,
    geo: source === "browser" ? { country: "TW", region: "TW-TPE", city: "Taipei" } : null,
    events,
  };
}

interface FakeBatch extends MessageBatch<unknown> {
  readonly acked: Set<string>;
  readonly retried: { delaySeconds?: number | undefined }[];
}

function batchOf(bodies: readonly unknown[], attempts = 1, queue = "tallyo-events"): FakeBatch {
  const acked = new Set<string>();
  const retried: { delaySeconds?: number | undefined }[] = [];
  return {
    queue,
    acked,
    retried,
    messages: bodies.map((body, index) => ({
      id: `m${index}`,
      timestamp: new Date(),
      body,
      attempts,
      ack: () => acked.add(`m${index}`),
      retry: () => {},
    })),
    ackAll: () => bodies.forEach((_, index) => acked.add(`m${index}`)),
    retryAll: (options) => retried.push(options ?? {}),
  };
}

async function rows<T>(sql: string): Promise<readonly T[]> {
  return ch.owner.select<T>(sql, new Map());
}

async function personOf(site: number, distinctId: string): Promise<string> {
  const [row] = await rows<{ key: string }>(
    `SELECT argMax(person_key, version) AS key FROM person_overrides WHERE site_id = ${site} AND distinct_id = '${distinctId}'`,
  );
  return row?.key ?? distinctId;
}

describe.each([
  { target: "events", table: "events", base: 0, maxSelects: 5 },
  { target: "events_v2", table: "events_v2", base: 100, maxSelects: 11 },
] as const)("into $table", ({ target, table, base, maxSelects }) => {
  const deps: ConsumerDeps = { get ch() { return pipeline; }, now: () => new Date(), log: () => {}, target };

  describe("A15 exactly once", () => {
    test("ClickHouse down: the batch is retried with backoff and nothing is acked; once it is back every event lands exactly once", async () => {
      const site = base + 101;
      const events = Array.from({ length: 5 }, (_, i) => track({ site, distinctId: "A", session: uuid(), at: T(i), entry: i === 0 }));
      const body = envelope(site, events);
      const down: ConsumerDeps = {
        ...deps,
        ch: scoped(createClickHouseHttp({ url: "http://127.0.0.1:1", user: "x", password: "x" }), ch.database),
      };

      for (const attempt of [1, 2, 3]) {
        const failed = batchOf([body], attempt);
        await consume(failed, down, LIVE_RETRY);
        expect(failed.acked.size).toBe(0);
        expect(failed.retried).toEqual([{ delaySeconds: [30, 60, 120][attempt - 1] }]);
      }

      const recovered = batchOf([body], 4);
      await consume(recovered, deps, LIVE_RETRY);
      expect([...recovered.acked]).toEqual(["m0"]);

      const again = batchOf([body, body], 5);
      await consume(again, deps, LIVE_RETRY);
      expect(again.acked.size).toBe(2);

      expect(await rows<{ n: string }>(`SELECT count() AS n FROM ${table} WHERE site_id = ${site}`)).toEqual([{ n: "5" }]);
      expect(LIVE_RETRY.delaySeconds(20)).toBe(900);
    });

    test("a script resend of a payload the collector answered 503 for is a fresh message and still stores nothing twice", async () => {
      const site = base + 102;
      const event = track({ site, distinctId: "B", session: uuid(), at: T(0), entry: true });
      await consume(batchOf([envelope(site, [event])]), deps, LIVE_RETRY);
      await consume(batchOf([envelope(site, [event, track({ site, distinctId: "B", session: uuid(), at: T(1) })])]), deps, LIVE_RETRY);
      expect(await rows<{ n: string }>(`SELECT count() AS n FROM ${table} WHERE site_id = ${site}`)).toEqual([{ n: "2" }]);
    });

    test("an undecodable message is acked and logged, never retried", async () => {
      const logged: string[] = [];
      const batch = batchOf([{ v: 99 }]);
      await consume(batch, { ...deps, log: (event) => logged.push(event) }, LIVE_RETRY);
      expect([...batch.acked]).toEqual(["m0"]);
      expect(batch.retried).toEqual([]);
      expect(logged).toEqual(["undecodable"]);
    });
  });

  describe("identity", () => {
    test("identify: the first identify of an anonymous id wins; events after it in the same batch carry the user's person", async () => {
      const site = base + 103;
      const s = uuid();
      await consume(
        batchOf([
          envelope(site, [
            track({ site, distinctId: "anon-1", session: s, at: T(0), entry: true }),
            { kind: "identify", anonId: "anon-1", userId: "user-1", timestamp: T(1) },
            track({ site, distinctId: "user-1", session: s, at: T(2) }),
          ]),
        ]),
        deps,
        LIVE_RETRY,
      );
      await consume(batchOf([envelope(site, [{ kind: "identify", anonId: "anon-1", userId: "user-2", timestamp: T(3) }])]), deps, LIVE_RETRY);
      expect(await personOf(site, "anon-1")).toBe("user-1");
      const stamped = await rows<{ distinct_id: string; same: number }>(
        `SELECT distinct_id, person_id = cityHash64('user-1') AS same FROM ${table} WHERE site_id = ${site} ORDER BY timestamp`,
      );
      expect(stamped).toEqual([
        { distinct_id: "anon-1", same: 1 },
        { distinct_id: "user-1", same: 1 },
      ]);
    });

    test("D53/A23 two browsers with the same email hash become one person; a later identify makes the whole person that user, every target terminal", async () => {
      const site = base + 104;
      const email = "em_" + "a".repeat(64);
      await consume(
        batchOf([envelope(site, [track({ site, distinctId: "phone", anonId: "phone", emailKey: email, session: uuid(), at: T(0), entry: true, name: "purchase" })])]),
        deps,
        LIVE_RETRY,
      );
      await consume(
        batchOf([envelope(site, [track({ site, distinctId: "laptop", anonId: "laptop", emailKey: email, session: uuid(), at: T(60), entry: true, name: "purchase" })])]),
        deps,
        LIVE_RETRY,
      );
      expect([await personOf(site, "phone"), await personOf(site, "laptop")]).toEqual([email, email]);

      await consume(batchOf([envelope(site, [{ kind: "identify", anonId: "laptop", userId: "user-9", timestamp: T(120) }])]), deps, LIVE_RETRY);
      expect([await personOf(site, "phone"), await personOf(site, "laptop"), await personOf(site, email)]).toEqual(["user-9", "user-9", "user-9"]);
      const targets = await rows<{ key: string }>(
        `SELECT DISTINCT argMax(person_key, version) AS key FROM person_overrides WHERE site_id = ${site} GROUP BY distinct_id`,
      );
      expect(targets).toEqual([{ key: "user-9" }]);
    });
  });

  describe("server events (A16, D42)", () => {
    test("a payment with a distinct_id inherits the visitor's latest browser session within 24 h, its channel, client and geo", async () => {
      const site = base + 105;
      const browserSession = uuid();
      await consume(
        batchOf([
          envelope(site, [
            track({ site, distinctId: "anon-7", session: browserSession, at: T(0), entry: true, channel: "Paid Search" }),
            { kind: "identify", anonId: "anon-7", userId: "user-42", timestamp: T(1) },
          ]),
        ]),
        deps,
        LIVE_RETRY,
      );
      const payment: TrackedEvent = {
        ...track({ site, distinctId: "user-42", session: "", at: T(600), name: "purchase", revenue: { orderId: "A-1001", amount: 1990, currency: "TWD" } }),
        session: { inherit: true },
        hostname: "",
        path: "",
      };
      const orphan: TrackedEvent = { ...payment, eventId: uuid(), distinctId: "user-unknown", revenue: undefined, name: "signup" };
      await consume(batchOf([envelope(site, [payment, orphan], "server")]), deps, LIVE_RETRY);
      const stored = await rows<Record<string, unknown>>(
        `SELECT distinct_id, toString(session_id) = '${browserSession}' AS same_session, is_session_entry, session_entry_channel,
           toString(session_browser) AS browser, toString(session_device) AS device, country, revenue, currency, order_id, source
         FROM ${table} WHERE site_id = ${site} AND source = 'server' ORDER BY distinct_id`,
      );
      expect(stored).toEqual([
        { distinct_id: "user-42", same_session: 1, is_session_entry: 0, session_entry_channel: "Paid Search", browser: "Safari", device: "Mobile", country: "TW", revenue: 1990, currency: "TWD", order_id: "A-1001", source: "server" },
        { distinct_id: "user-unknown", same_session: 0, is_session_entry: 0, session_entry_channel: "Unassigned", browser: "", device: "", country: "", revenue: 0, currency: "", order_id: "", source: "server" },
      ]);
    });

    test("a named session wins over the person's later session, up to 7 days back; a person's browser event older than 24 h is not inherited", async () => {
      const site = base + 106;
      const named = uuid();
      const later = uuid();
      await consume(
        batchOf([
          envelope(site, [
            track({ site, distinctId: "anon-n", session: named, at: T(0), entry: true, channel: "Organic Social" }),
            track({ site, distinctId: "anon-n", session: later, at: T(60), entry: true, channel: "Paid Search" }),
            track({ site, distinctId: "anon-old", session: uuid(), at: T(0), entry: true, channel: "Paid Search" }),
          ]),
        ]),
        deps,
        LIVE_RETRY,
      );
      const server = (distinctId: string, at: string, sessionId?: string): TrackedEvent => ({
        ...track({ site, distinctId, session: "", at, name: "signup" }),
        session: { inherit: true, ...(sessionId ? { sessionId } : {}) },
        hostname: "",
        path: "",
      });
      await consume(
        batchOf([
          envelope(
            site,
            [server("anon-n", T(6 * 24 * 60), named), server("anon-n", T(120)), server("anon-old", T(24 * 60 + 1)), server("anon-n", T(8 * 24 * 60), named)],
            "server",
          ),
        ]),
        deps,
        LIVE_RETRY,
      );
      const stored = await rows<Record<string, unknown>>(
        `SELECT distinct_id, toString(session_id) AS session, session_entry_channel AS channel, country
         FROM ${table} WHERE site_id = ${site} AND source = 'server' ORDER BY timestamp`,
      );
      expect(stored.map((row) => ({ ...row, session: row.session === named ? "named" : row.session === later ? "later" : "new" }))).toEqual([
        { distinct_id: "anon-n", session: "later", channel: "Paid Search", country: "TW" },
        { distinct_id: "anon-old", session: "new", channel: "Unassigned", country: "" },
        { distinct_id: "anon-n", session: "named", channel: "Organic Social", country: "TW" },
        { distinct_id: "anon-n", session: "named", channel: "Unassigned", country: "" },
      ]);
    });

    test("a batch of 1,500 server events across two sites inherits with one lookup query per site", async () => {
      const sites = [base + 107, base + 108];
      await consume(
        batchOf(sites.map((site) => envelope(site, [track({ site, distinctId: `visitor-${site}`, session: uuid(), at: T(0), entry: true, channel: "Paid Search" })]))),
        deps,
        LIVE_RETRY,
      );
      const selects: string[] = [];
      const failures: unknown[] = [];
      const counting: ConsumerDeps = {
        ...deps,
        log: (event, detail) => event === "batch_failed" && failures.push(detail),
        ch: { ...deps.ch, select: (text, params, options) => (selects.push(text), deps.ch.select(text, params, options)) },
      };
      const bodies = sites.flatMap((site) =>
        Array.from({ length: 750 / 75 }, () =>
          envelope(
            site,
            Array.from({ length: 75 }, (_, i) => ({
              ...track({ site, distinctId: i % 2 ? `visitor-${site}` : `stranger-${i}`, session: "", at: T(30), name: "purchase" }),
              session: { inherit: true } as const,
              hostname: "",
              path: "",
            })),
            "server",
          ),
        ),
      );
      const batch = batchOf(bodies);
      await consume(batch, counting, LIVE_RETRY);
      expect(failures).toEqual([]);
      expect(batch.retried).toEqual([]);
      expect(selects.filter((text) => text.includes("ASOF")).length).toBe(2);
      expect(selects.length).toBeLessThanOrEqual(maxSelects);
      const stored = await rows<{ site_id: number; channel: string; n: string }>(
        `SELECT site_id, session_entry_channel AS channel, count() AS n FROM ${table}
         WHERE site_id IN (${sites.join(",")}) AND source = 'server' GROUP BY site_id, channel ORDER BY site_id, channel`,
      );
      expect(stored).toEqual([
        { site_id: base + 107, channel: "Paid Search", n: "370" },
        { site_id: base + 107, channel: "Unassigned", n: "380" },
        { site_id: base + 108, channel: "Paid Search", n: "370" },
        { site_id: base + 108, channel: "Unassigned", n: "380" },
      ]);
    });
  });
});

describe("page titles", () => {
  test("each page keeps the newest title it sent, so a renamed page shows its new name", async () => {
    const deps: ConsumerDeps = { get ch() { return pipeline; }, now: () => new Date(), log: () => {}, target: "events_v2" };
    const site = 951;
    const page = (minutes: number, path: string, title?: string) => track({ site, distinctId: "T", session: uuid(), at: T(minutes), path, ...(title ? { title } : {}) });
    await consume(batchOf([envelope(site, [page(0, "/box", "冬季禮盒 | 小島"), page(4, "/candle", "木質蠟燭"), page(2, "/plain")])]), deps, LIVE_RETRY);
    await consume(batchOf([envelope(site, [page(5, "/box", "冬季香氛禮盒 | 小島"), page(3, "/candle", "舊名稱")])]), deps, LIVE_RETRY);
    expect(await rows<{ url_path: string; title: string }>(`SELECT url_path, title FROM site_page_titles(site_id = ${site}) ORDER BY url_path`)).toEqual([
      { url_path: "/box", title: "冬季香氛禮盒 | 小島" },
      { url_path: "/candle", title: "木質蠟燭" },
    ]);
  });
});

describe("tracking-link clicks", () => {
  const click = (linkId: string, minutes: number) => ({ kind: "link_click", v: 1, chId: 901, linkId, timestamp: T(minutes) });

  test("a batch from the clicks queue lands in link_clicks in one insert; a malformed message is acked and dropped", async () => {
    const batch = batchOf([click("lnk_mia00001", 0), click("lnk_mia00001", 1), click("lnk_line0001", 2), { kind: "link_click", v: 1, chId: 901, linkId: "bad" }], 1, "tallyo-clicks");
    await consumeClicks(batch, { ch: pipeline, log: () => {} }, LIVE_RETRY);
    expect(batch.acked.size).toBe(4);
    expect(await rows<{ link_id: string; n: string }>("SELECT toString(link_id) AS link_id, count() AS n FROM link_clicks WHERE site_id = 901 GROUP BY link_id ORDER BY link_id")).toEqual([
      { link_id: "lnk_line0001", n: "1" },
      { link_id: "lnk_mia00001", n: "2" },
    ]);
  });

  test("ClickHouse down: the batch is retried with backoff and nothing is acked", async () => {
    const batch = batchOf([click("lnk_mia00001", 3)], 2, "tallyo-clicks");
    const down = scoped(createClickHouseHttp({ url: "http://127.0.0.1:1", user: "x", password: "x" }), ch.database);
    await consumeClicks(batch, { ch: down, log: () => {} }, LIVE_RETRY);
    expect(batch.acked.size).toBe(0);
    expect(batch.retried).toEqual([{ delaySeconds: 60 }]);
  });
});
