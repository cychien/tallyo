import { beforeAll, describe, expect, test } from "vitest";

import { Seed, siteHandle } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, testClickHouse } from "../test/clickhouse.js";
import { siteActivity } from "./activity.js";
import { analyticsClickHouse } from "./clickhouse.js";
import { listEventNames } from "./discover.js";
import type { AnalyticsDeps } from "./engine.js";

/**
 * The install check (when a site last received an event, and its first visit) and the event names'
 * last-seen instants, over a real ClickHouse as the analytics user.
 */
const QUIET = 47;
const LIVE = 48;
const EMPTY = 49;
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
  test("each name with its count and the instant it was last seen in the range", async () => {
    expect(await listEventNames(deps, siteHandle(QUIET), { last: "90d" })).toEqual([
      { name: "$pageview", events: 3, lastSeenAt: "2026-11-01T10:01:00.000Z" },
      { name: "signup", events: 2, lastSeenAt: "2026-09-01T02:02:00.000Z" },
      { name: "purchase", events: 1, lastSeenAt: "2026-11-01T10:05:00.000Z" },
    ]);
  });
});
