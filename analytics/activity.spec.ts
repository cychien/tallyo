import { beforeAll, describe, expect, test } from "vitest";

import { Seed, siteHandle } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, testClickHouse } from "../test/clickhouse.js";
import { siteActivity } from "./activity.js";
import { analyticsClickHouse } from "./clickhouse.js";
import { cityCountries, listEventNames } from "./discover.js";
import type { AnalyticsDeps } from "./engine.js";

/**
 * The install check (when a site last received an event, and its first visit), the event names'
 * last-seen instants and the country of each city, over a real ClickHouse as the analytics user.
 */
const QUIET = 47;
const LIVE = 48;
const EMPTY = 49;
const PLACES = 46;
const NOW = new Date("2026-11-05T04:00:00Z");
const NO_GEO = { country: "", region: "", city: "" };

let deps: AnalyticsDeps;

beforeAll(async () => {
  const ch = await testClickHouse();
  const pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  const seed = new Seed(QUIET);
  seed.serverEvent("server-only", "2026-08-31T22:00:00Z", { name: "signup" });
  seed.visit({ who: "ann", at: "2026-09-01T02:00:00Z", landing: "/hello", geo: { country: "TW", region: "TW-KHH", city: "Kaohsiung" }, events: [{ path: "/hello" }, { name: "signup", after: 2 }] });
  seed.visit({ who: "ben", at: "2026-11-01T10:00:00Z", geo: NO_GEO, events: [{ path: "/" }, { path: "/pricing", after: 1 }, { name: "purchase", after: 5 }] });
  await seed.write(pipeline);
  const live = new Seed(LIVE);
  live.visit({ who: "dee", at: "2026-11-05T01:00:00Z", landing: "", geo: NO_GEO, events: [{ name: "app_open" }, { name: "app_open", after: 179.5 }] });
  await live.write(pipeline);
  const places = new Seed(PLACES);
  places.visit({ who: "amy", at: "2026-11-02T01:00:00Z", geo: { country: "US", region: "US-IL", city: "Springfield" }, events: [{ path: "/" }] });
  places.visit({ who: "bob", at: "2026-11-02T02:00:00Z", geo: { country: "US", region: "US-MO", city: "Springfield" }, events: [{ path: "/" }] });
  places.visit({ who: "cat", at: "2026-11-02T03:00:00Z", geo: { country: "AU", region: "AU-QLD", city: "Springfield" }, events: [{ path: "/" }] });
  places.visit({ who: "dan", at: "2026-11-02T04:00:00Z", geo: { country: "TW", region: "TW-TPE", city: "Taipei" }, events: [{ path: "/" }] });
  places.visit({ who: "eve", at: "2026-09-01T04:00:00Z", geo: { country: "JP", region: "JP-13", city: "Tokyo" }, events: [{ path: "/" }] });
  await places.write(pipeline);
  deps = { clickhouse: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")), goals: async () => [], now: () => NOW };
}, 60_000);

describe("site activity", () => {
  test("a site that never received an event has neither", async () => {
    expect(await siteActivity(deps, siteHandle(EMPTY))).toEqual({ lastEventAt: null, firstVisit: null });
  });

  test("the first visit is the earliest browser visit, a server event before it aside", async () => {
    const { firstVisit } = await siteActivity(deps, siteHandle(QUIET));
    expect(firstVisit).toEqual({ city: "Kaohsiung", country: "TW", page: "/hello", at: "2026-09-01T02:00:00.000Z" });
  });

  test("the last event is the latest receipt of the last day", async () => {
    expect(await siteActivity(deps, siteHandle(LIVE))).toEqual({
      lastEventAt: "2026-11-05T03:59:30.000Z",
      firstVisit: { city: null, country: null, page: null, at: "2026-11-05T01:00:00.000Z" },
    });
  });

  test("a quiet site looks back 30 days once it has published history; without it, one day", async () => {
    const withHistory = siteHandle(QUIET, "Asia/Taipei", "TWD", { history: { firstEventAt: new Date("2026-08-31T22:00:00Z"), retentionDays: 1125 } });
    expect((await siteActivity(deps, withHistory)).lastEventAt).toBe("2026-11-01T10:05:00.000Z");
    expect((await siteActivity(deps, siteHandle(QUIET))).lastEventAt).toBeNull();
  });
});

describe("event names", () => {
  test("each name with its count, the instant it first arrived and the instant it was last seen in the range", async () => {
    expect(await listEventNames(deps, siteHandle(QUIET), { last: "90d" })).toEqual([
      { name: "$pageview", events: 3, firstSeenAt: "2026-09-01T02:00:00.000Z", lastSeenAt: "2026-11-01T10:01:00.000Z" },
      { name: "signup", events: 2, firstSeenAt: "2026-08-31T22:00:00.000Z", lastSeenAt: "2026-09-01T02:02:00.000Z" },
      { name: "purchase", events: 1, firstSeenAt: "2026-11-01T10:05:00.000Z", lastSeenAt: "2026-11-01T10:05:00.000Z" },
    ]);
  });

  test("a name first arrived before the range keeps that first instant", async () => {
    expect(await listEventNames(deps, siteHandle(QUIET), { last: "7d" })).toEqual([
      { name: "$pageview", events: 2, firstSeenAt: "2026-09-01T02:00:00.000Z", lastSeenAt: "2026-11-01T10:01:00.000Z" },
      { name: "purchase", events: 1, firstSeenAt: "2026-11-01T10:05:00.000Z", lastSeenAt: "2026-11-01T10:05:00.000Z" },
    ]);
  });
});

describe("city countries", () => {
  test("each city reads as the country it was seen in most within the range; cities not seen are left out", async () => {
    expect(await cityCountries(deps, siteHandle(PLACES), { last: "30d" }, ["Springfield", "Taipei", "Tokyo", "Atlantis"])).toEqual({ Springfield: "US", Taipei: "TW" });
    expect(await cityCountries(deps, siteHandle(PLACES), { last: "30d" }, [])).toEqual({});
  });
});
