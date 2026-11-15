import { describe, expect, test } from "vitest";

import { siteHandle } from "../test/analytics-seed.js";
import { describeQueryModel } from "./describe.js";
import { prepareQuery } from "./engine.js";
import { reportDefinitionSchema } from "./model.js";
import { resolveQuery } from "./resolve.js";

const NOW = new Date("2026-11-04T04:00:00Z");

function windowOf(firstEventAt: Date | undefined, retentionDays: number, kind: "trend" | "ranking" | "funnel") {
  const site = siteHandle(1, "Asia/Taipei", "TWD", { history: { firstEventAt, retentionDays }, rollups: { ready: false } });
  const report =
    kind === "trend"
      ? { kind, interval: "month", metrics: ["visitors"] }
      : kind === "ranking"
        ? { kind, dimension: "channel", metrics: ["visitors"] }
        : { kind, steps: [{ match: { kind: "pageview", path: "/pricing" } }, { match: { kind: "event", event: "purchase" } }] };
  return resolveQuery(site, reportDefinitionSchema.parse({ range: { preset: "all_time" }, report }), new Map(), NOW).window.dates;
}

describe("AT1: All time runs from the site's first retained event to today", () => {
  test("on the overview, rankings and funnels, from the local day of the first stored event", () => {
    const first = new Date("2024-03-09T17:30:00Z");
    for (const kind of ["trend", "ranking", "funnel"] as const) {
      expect(windowOf(first, 1125, kind), kind).toMatchObject({ from: "2024-03-10", to: "2026-11-04", timezone: "Asia/Taipei" });
    }
  });

  test("never before the retention cut, so a plan's deleted history stays out of the range", () => {
    expect(windowOf(new Date("2020-01-01T00:00:00Z"), 395, "trend")).toMatchObject({ from: "2025-10-05", to: "2026-11-04" });
  });

  test("a site with no stored event yet answers for today", () => {
    expect(windowOf(undefined, 395, "trend")).toMatchObject({ from: "2026-11-04", to: "2026-11-04" });
  });

  test("the query tool offers it to agents", () => {
    expect(JSON.stringify(describeQueryModel().ranges)).toContain("all_time");
  });
});

describe("a range reaching back before the site's first retained event", () => {
  async function metaOf(firstEventAt: Date) {
    const site = siteHandle(1, "Asia/Taipei", "TWD", { history: { firstEventAt, retentionDays: 760 }, rollups: { ready: false } });
    const deps = { clickhouse: { run: async () => [] }, goals: async () => [], now: () => NOW };
    const definition = reportDefinitionSchema.parse({ range: { last: "30d" }, report: { kind: "trend", interval: "hour", metrics: ["visitors"] } });
    return (await (await prepareQuery(deps, site, definition)).run()).meta;
  }

  test("names the first day with data, so averages leave out the days before tracking began", async () => {
    expect((await metaOf(new Date("2026-11-02T20:00:00Z"))).firstDataDay).toBe("2026-11-03");
  });

  test("names none when the range starts after it", async () => {
    expect((await metaOf(new Date("2026-01-01T00:00:00Z"))).firstDataDay).toBeUndefined();
  });
});
