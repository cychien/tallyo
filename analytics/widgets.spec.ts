import { beforeAll, describe, expect, test } from "vitest";

import { Seed, siteHandle } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, testClickHouse } from "../test/clickhouse.js";
import { analyticsClickHouse } from "./clickhouse.js";
import type { AnalyticsDeps } from "./engine.js";
import { recentBuckets } from "./widgets.js";

/** The pulse widget's numbers (即時心電圖) over a real ClickHouse as the analytics user. */
const SITE = 61;
const NOW = new Date("2026-11-05T04:00:30Z");

let deps: AnalyticsDeps;

beforeAll(async () => {
  const ch = await testClickHouse();
  const pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  const seed = new Seed(SITE);
  seed.visit({ who: "ann", at: "2026-11-05T03:45:00Z", events: [{ path: "/" }, { path: "/a" }, { name: "signup" }] });
  seed.serverEvent("ann", "2026-11-05T03:50:00Z", { name: "purchase" });
  seed.visit({ who: "ben", at: "2026-11-05T03:59:00Z", events: [{ path: "/" }] });
  seed.visit({ who: "ben", at: "2026-11-05T04:00:10Z", events: [{ path: "/b" }] });
  seed.visit({ who: "cat", at: "2026-11-05T03:10:00Z", events: [{ path: "/" }] });
  seed.visit({ who: "dee", at: "2026-11-04T03:30:00Z", events: [{ path: "/" }] });
  await seed.write(pipeline);
  deps = { clickhouse: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")), goals: async () => [], now: () => NOW };
}, 60_000);

const at = (length: number, values: Readonly<Record<number, number>>) => Array.from({ length }, (_, index) => values[index] ?? 0);

describe("pulse", () => {
  test("the last 30 minutes count browser pageviews by minute, the current minute last", async () => {
    expect(await recentBuckets(deps, siteHandle(SITE), "30m", "views")).toEqual({ total: 4, buckets: at(30, { 14: 1, 15: 1, 28: 1, 29: 1 }) });
  });

  test("visitors are the people with any browser event, each once in the total", async () => {
    expect(await recentBuckets(deps, siteHandle(SITE), "30m", "visitors")).toEqual({ total: 2, buckets: at(30, { 14: 1, 15: 1, 16: 1, 28: 1, 29: 1 }) });
  });

  test("the last 24 hours count by hour and leave out what is older", async () => {
    expect(await recentBuckets(deps, siteHandle(SITE), "24h", "views")).toEqual({ total: 5, buckets: at(24, { 22: 4, 23: 1 }) });
    expect(await recentBuckets(deps, siteHandle(SITE), "24h", "visitors")).toEqual({ total: 3, buckets: at(24, { 22: 3, 23: 1 }) });
  });
});
