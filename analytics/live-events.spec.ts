import { beforeAll, describe, expect, test } from "vitest";

import { Seed, siteHandle } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, testClickHouse } from "../test/clickhouse.js";
import { analyticsClickHouse } from "./clickhouse.js";
import type { AnalyticsDeps } from "./engine.js";
import { decodeLiveCursor, LIVE_EVENTS_PAGE, liveEvents } from "./live-events.js";

/** The live event list, over a real ClickHouse as the analytics user. Rows are written now, so times are relative to now. */
const SITE = 61;
const OTHER = 62;
const BUSY = 63;
const ANON = "0193a6f2-7c1e-7b40-9f00-123456789abc";
const NOW = new Date();
const ago = (seconds: number) => new Date(NOW.getTime() - seconds * 1000).toISOString();
const BUSY_EVENTS = LIVE_EVENTS_PAGE + 12;

let deps: AnalyticsDeps;

beforeAll(async () => {
  const ch = await testClickHouse();
  const pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  const seed = new Seed(SITE);
  seed.visit({ who: ANON, at: ago(600), events: [{ path: "/pricing", properties: { plan: "pro" } }] });
  seed.visit({ who: "u_42", at: ago(60), events: [{ name: "add_to_cart", path: "/products/mug" }] });
  seed.serverEvent("u_42", ago(30), { name: "purchase", revenue: { orderId: "SS-1", amount: 1280, currency: "TWD" } });
  seed.visit({ who: "u_7", at: ago(20 * 60), events: [{ path: "/" }] });
  await seed.write(pipeline);
  const other = new Seed(OTHER);
  other.visit({ who: "u_9", at: ago(10), events: [{ path: "/elsewhere" }] });
  await other.write(pipeline);
  const busy = new Seed(BUSY);
  for (let index = 0; index < BUSY_EVENTS; index++) busy.visit({ who: `u_${index}`, at: ago(index * 5 + 1), events: [{ path: `/p/${index}` }] });
  await busy.write(pipeline);
  deps = { clickhouse: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")), goals: async () => [], now: () => NOW };
}, 60_000);

describe("live events", () => {
  test("lists the last 15 minutes newest first, with who sent them, their person and what they carried", async () => {
    const { events, windowMinutes, older } = await liveEvents(deps, siteHandle(SITE));
    expect(windowMinutes).toBe(15);
    expect(older).toBeNull();
    expect(events.map((event) => event.name)).toEqual(["purchase", "add_to_cart", "$pageview"]);
    const [purchase, cart, pageview] = events;
    expect(purchase).toMatchObject({ source: "server", distinctId: "u_42", anonymous: false, path: null, revenue: { amount: "1280", currency: "TWD", orderId: "SS-1" } });
    expect(cart).toMatchObject({ source: "browser", distinctId: "u_42", anonymous: false, path: "/products/mug", hostname: "shop.example.com", revenue: null });
    expect(pageview).toMatchObject({ distinctId: ANON, anonymous: true, path: "/pricing", properties: { plan: "pro" } });
    expect(pageview!.at).toBe(ago(600));
    expect(purchase!.personId).toBe(cart!.personId);
    expect(pageview!.personId).not.toBe(cart!.personId);
  });

  test("comes a page at a time, each older page continuing where the last stopped", async () => {
    const first = await liveEvents(deps, siteHandle(BUSY));
    expect(first.events).toHaveLength(LIVE_EVENTS_PAGE);
    expect(first.older).not.toBeNull();
    const second = await liveEvents(deps, siteHandle(BUSY), { before: first.older! });
    expect(second.events).toHaveLength(BUSY_EVENTS - LIVE_EVENTS_PAGE);
    expect(second.older).toBeNull();
    const paths = [...first.events, ...second.events].map((event) => event.path);
    expect(paths).toEqual(Array.from({ length: BUSY_EVENTS }, (_, index) => `/p/${index}`));
  });

  test("a poll since the previous answer's next gets only what was written after it", async () => {
    const first = await liveEvents(deps, siteHandle(SITE));
    expect(Date.parse(first.next)).toBe(NOW.getTime() - 15_000);
    expect(first.asOf).toBe(NOW.toISOString());
    const later = await liveEvents(deps, siteHandle(SITE), { since: new Date(NOW.getTime() + 60_000) });
    expect(later.events).toEqual([]);
  });

  test("reads nothing from a cursor it did not write", async () => {
    expect(decodeLiveCursor("2026-11-21T00:00:00.000Z")).toBeNull();
    expect((await liveEvents(deps, siteHandle(SITE), { before: "nope" })).events).toEqual([]);
  });

  test("never shows another site's events", async () => {
    const { events } = await liveEvents(deps, siteHandle(OTHER));
    expect(events.map((event) => event.distinctId)).toEqual(["u_9"]);
  });
});
