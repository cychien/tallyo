import { describe, expect, test } from "vitest";

import type { SiteHistory } from "../tenancy/index.js";
import { siteHandle } from "../test/analytics-seed.js";
import { prepareQuery } from "./engine.js";
import { reportDefinitionSchema } from "./model.js";
import { resolveRange } from "./resolve.js";

const NOW = new Date("2026-11-04T04:00:00Z");
const FREE = { firstEventAt: new Date("2025-01-01T00:00:00Z"), retentionDays: 760, visibleDays: 183 };
const dates = (range: Parameters<typeof resolveRange>[0], history: SiteHistory = FREE) => resolveRange(range, "Asia/Taipei", NOW, history).dates;

describe("a plan that shows only its last months of history", () => {
  test("a range inside what the plan shows is left alone", () => {
    expect(dates({ last: "90d" })).toMatchObject({ from: "2026-08-07", to: "2026-11-04" });
    expect(dates({ from: "2026-05-06", to: "2026-06-01" })).toMatchObject({ from: "2026-05-06", to: "2026-06-01" });
  });

  test("a range reaching further back starts at the first day shown, all time included", () => {
    expect(dates({ last: "12mo" })).toMatchObject({ from: "2026-05-06", to: "2026-11-04" });
    expect(dates({ preset: "this_year" })).toMatchObject({ from: "2026-05-06", to: "2026-11-04" });
    expect(dates({ preset: "all_time" })).toMatchObject({ from: "2026-05-06", to: "2026-11-04" });
    expect(dates({ from: "2026-04-01", to: "2026-05-10" })).toMatchObject({ from: "2026-05-06", to: "2026-05-10" });
  });

  test("a range that ends before it is empty: no instant of it is read", () => {
    const window = resolveRange({ from: "2025-11-04", to: "2026-05-05" }, "Asia/Taipei", NOW, FREE);
    expect(window.dates).toMatchObject({ from: "2026-05-06", to: "2026-05-05" });
    expect(window.end.getTime()).toBe(window.start.getTime());
  });

  test("a plan that shows everything keeps the whole range", () => {
    expect(dates({ last: "12mo" }, { ...FREE, visibleDays: undefined })).toMatchObject({ from: "2025-11-05", to: "2026-11-04" });
  });

  test.each(["trend", "ranking", "funnel"] as const)("an empty range answers a %s with nothing, on rows and on rollups", async (kind) => {
    const report =
      kind === "trend"
        ? { kind, interval: "day", metrics: ["visitors", "revenue"] }
        : kind === "ranking"
          ? { kind, dimension: "channel", metrics: ["visitors"] }
          : { kind, steps: [{ match: { kind: "pageview", path: "/pricing" } }, { match: { kind: "event", event: "purchase" } }] };
    const definition = reportDefinitionSchema.parse({ range: { from: "2025-11-04", to: "2026-05-05" }, report });
    const deps = { clickhouse: { run: async () => [] }, goals: async () => [], now: () => NOW };
    for (const rollups of [{ ready: false }, { ready: true, gen: 1, build: 1, timezone: "Asia/Taipei" }] as const) {
      const site = siteHandle(1, "Asia/Taipei", "TWD", { history: FREE, rollups });
      const result = await (await prepareQuery(deps, site, definition)).run();
      expect(result.meta.range).toMatchObject({ from: "2026-05-06", to: "2026-05-05" });
      if (result.kind === "trend") expect(result.series).toEqual([]);
    }
  });
});
