import { beforeAll, describe, expect, test } from "vitest";

import { Seed, siteHandle } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, testClickHouse } from "../test/clickhouse.js";
import { analyticsClickHouse } from "./clickhouse.js";
import type { AnalyticsDeps } from "./engine.js";
import { liveVisitors } from "./live.js";

/** Visitors right now, over a real ClickHouse as the analytics user. */
const SITE = 51;
const QUIET = 52;
const NOW = new Date("2026-11-05T04:00:30Z");
const NO_GEO = { country: "", region: "", city: "" };

let deps: AnalyticsDeps;

beforeAll(async () => {
  const ch = await testClickHouse();
  const pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  const seed = new Seed(SITE);
  seed.visit({ who: "ann", at: "2026-11-05T03:57:10Z", geo: NO_GEO, events: [{ path: "/" }, { path: "/pricing", after: 2 }] });
  seed.visit({ who: "ben", at: "2026-11-05T03:59:40Z", geo: NO_GEO, events: [{ path: "/" }] });
  seed.visit({ who: "cat", at: "2026-11-05T03:50:00Z", geo: NO_GEO, events: [{ path: "/" }] });
  seed.visit({ who: "old", at: "2026-11-05T03:00:00Z", geo: NO_GEO, events: [{ path: "/" }] });
  seed.serverEvent("dan", "2026-11-05T03:59:00Z", { name: "purchase" });
  await seed.write(pipeline);
  deps = { clickhouse: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")), goals: async () => [], now: () => NOW };
}, 60_000);

describe("live visitors", () => {
  test("counts unique browsing people of the last five minutes, not server events or earlier visits", async () => {
    const live = await liveVisitors(deps, siteHandle(SITE));
    expect(live.visitors).toBe(2);
    expect(live.windowMinutes).toBe(5);
    expect(live.asOf).toBe(NOW.toISOString());
  });

  test("gives each of the last 30 minutes its unique visitors, oldest first, ending with the current minute", async () => {
    const { minutes } = await liveVisitors(deps, siteHandle(SITE));
    expect(minutes).toHaveLength(30);
    expect(minutes.at(-1)!.start).toBe("2026-11-05T04:00:00.000Z");
    expect(minutes[0]!.start).toBe("2026-11-05T03:31:00.000Z");
    const at = (iso: string) => minutes.find((minute) => minute.start === iso)?.visitors;
    expect(at("2026-11-05T03:57:00.000Z")).toBe(1);
    expect(at("2026-11-05T03:59:00.000Z")).toBe(2);
    expect(at("2026-11-05T03:50:00.000Z")).toBe(1);
    expect(at("2026-11-05T03:58:00.000Z")).toBe(0);
  });

  test("a quiet site has nobody on it", async () => {
    const live = await liveVisitors(deps, siteHandle(QUIET));
    expect(live.visitors).toBe(0);
    expect(live.minutes.every((minute) => minute.visitors === 0)).toBe(true);
  });
});
