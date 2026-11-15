import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import type { AnalyticsClickHouse, QueryInput } from "../analytics/index.js";
import { reportSnapshots } from "../schema/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { pruneSnapshots } from "./snapshots.js";

/**
 * Stale-while-revalidate reports through the real server, with a counting ClickHouse stand-in
 * (every run answers `visitors` = the run's number) and a clock the spec moves.
 */
let app: TestApp;
let clock: Date;
let runs: number;
let gate: Promise<void> | undefined;
let release: () => void = () => {};
let failNext = false;
let orgId: string;
let siteId: string;

const T0 = new Date("2026-11-03T04:00:00.000Z");
const later = (seconds: number) => new Date(T0.getTime() + seconds * 1000);

const fakeClickHouse: AnalyticsClickHouse = {
  run: async () => {
    const visitors = ++runs;
    if (gate) await gate;
    if (failNext) {
      failNext = false;
      throw new Error("ClickHouse is down");
    }
    return [{ bucket: "", visitors }] as never;
  },
};

/** Holds every ClickHouse run until `release()`. */
function hold(): void {
  gate = new Promise((resolve) => {
    release = () => {
      gate = undefined;
      resolve();
    };
  });
}

const today: QueryInput = { siteId: "", range: { preset: "today" }, report: { kind: "trend", metrics: ["visitors"] } };
const owner = () => app.as("owner", orgId);
const query = (overrides: Partial<QueryInput> = {}) => owner().call("query", { ...today, siteId, ...overrides } as QueryInput);

beforeEach(async () => {
  clock = T0;
  runs = 0;
  gate = undefined;
  failNext = false;
  app = await startApp({ analytics: fakeClickHouse, now: () => clock });
  await addUsers(app.db, { id: "owner", email: "owner@x.test" });
  orgId = (await app.as("owner").call("createOrg", { name: "Shop Co" })).id;
  siteId = (await owner().call("createSite", { name: "Shop", domain: "shop.example.com" })).id;
});

afterEach(async () => {
  await app.settled();
  await app.close();
});

const snapshotCount = async () => (await app.db.select().from(reportSnapshots).where(eq(reportSnapshots.siteId, siteId))).length;

describe("c2 a report opened again", () => {
  test("the first open computes; a second within 10 s answers the stored result without ClickHouse", async () => {
    const first = await query();
    expect(first).toMatchObject({ totals: { visitors: 1 }, computedAt: "2026-11-03T04:00:00.000Z", refreshing: false });
    clock = later(10);
    const second = await query();
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(runs).toBe(1);
    await app.settled();
    expect(runs).toBe(1);
  });

  test("past 10 s it answers the stored result at once, and the background recompute replaces it and tells open pages", async () => {
    await query();
    clock = later(11);
    const stale = await query();
    expect(stale).toMatchObject({ totals: { visitors: 1 }, computedAt: "2026-11-03T04:00:00.000Z", refreshing: true });
    await app.settled();
    expect(runs).toBe(2);
    const fresh = await query();
    expect(fresh).toMatchObject({ totals: { visitors: 2 }, computedAt: "2026-11-03T04:00:11.000Z", refreshing: false });
    const scope = `org:${orgId}`;
    const events = await app.db.execute<{ scope: string; tags: unknown }>(
      sql`select scope, tags from sync_events where tags @> ${JSON.stringify([["report_snapshots", siteId]])}::jsonb`,
    );
    expect(rowsOf(events)).toEqual([{ scope, tags: [["report_snapshots", siteId]] }]);
  });

  test("a closed window stays fresh for 5 minutes, then is recomputed before answering", async () => {
    const yesterday = { range: { preset: "yesterday" as const } };
    await query(yesterday);
    clock = later(300);
    expect(await query(yesterday)).toMatchObject({ totals: { visitors: 1 }, refreshing: false });
    clock = later(301);
    expect(await query(yesterday)).toMatchObject({ totals: { visitors: 2 }, computedAt: "2026-11-03T04:05:01.000Z", refreshing: false });
  });

  test("past 30 s it never answers the stored result: it recomputes first, and concurrent opens share the run", async () => {
    await query();
    clock = later(31);
    hold();
    const opens = Promise.all([query(), query()]);
    await waitFor(() => runs === 2);
    release();
    expect((await opens).map((result) => [result.kind === "trend" && result.totals.visitors, result.computedAt, result.refreshing])).toEqual([
      [2, "2026-11-03T04:00:31.000Z", false],
      [2, "2026-11-03T04:00:31.000Z", false],
    ]);
    await app.settled();
    expect(runs).toBe(2);
  });

  test("runReport shares the snapshot of the same definition", async () => {
    await query({ range: { last: "7d" } });
    const report = await owner().call("saveReport", { siteId, name: "Week", definition: { range: { last: "7d" }, report: { kind: "trend", metrics: ["visitors"] } } });
    expect(await owner().call("runReport", { siteId, reportId: report.id })).toMatchObject({
      totals: { visitors: 1 },
      computedAt: "2026-11-03T04:00:00.000Z",
    });
    expect(runs).toBe(1);
  });
});

describe("c2 what a snapshot is keyed by", () => {
  test("another definition is another report", async () => {
    await query();
    await query({ report: { kind: "trend", metrics: ["visitors", "sessions"] } });
    await query({ filters: [{ dimension: "channel", op: "is", values: ["Direct"] }] });
    expect(runs).toBe(3);
  });

  test("a site currency or timezone change never serves the old snapshot", async () => {
    await query();
    await owner().call("updateSite", { siteId, currency: "USD" });
    const inUsd = await query();
    expect(inUsd).toMatchObject({ meta: { currency: "USD" }, totals: { visitors: 2 }, refreshing: false });
    await owner().call("updateSite", { siteId, timezone: "Europe/London" });
    expect(await query()).toMatchObject({ meta: { range: { timezone: "Europe/London" } }, totals: { visitors: 3 } });
    expect(runs).toBe(3);
  });

  test("deleting a goal the report names is another report", async () => {
    const goal = await owner().call("createGoal", { siteId, name: "Signup", match: { kind: "event", event: "signup" } });
    const withGoal = { report: { kind: "trend" as const, metrics: ["visitors" as const, { goal: goal.id, measure: "conversions" as const }] } };
    await query(withGoal);
    await owner().call("deleteGoal", { siteId, goalId: goal.id });
    expect(await query(withGoal)).toMatchObject({ issues: [{ kind: "goal_deleted", goalId: goal.id, goalName: "Signup" }], totals: { visitors: 2 } });
    expect(runs).toBe(2);
  });

  test("changing what completes a goal the report names is another report; renaming it is not", async () => {
    const goal = await owner().call("createGoal", { siteId, name: "Signup", match: { kind: "event", event: "signup" } });
    const withGoal = { report: { kind: "trend" as const, metrics: [{ goal: goal.id, measure: "conversions" as const }] } };
    await query(withGoal);
    expect(await owner().call("updateGoal", { siteId, goalId: goal.id, name: "Sign-up", match: { kind: "event", event: "signup" } })).toMatchObject({ name: "Sign-up" });
    await query(withGoal);
    expect(runs).toBe(1);
    await owner().call("updateGoal", { siteId, goalId: goal.id, name: "Sign-up", match: { kind: "pageview", path: "/welcome" } });
    await query(withGoal);
    expect(runs).toBe(2);
    await owner().call("deleteGoal", { siteId, goalId: goal.id });
    await expect(owner().call("updateGoal", { siteId, goalId: goal.id, name: "Gone", match: { kind: "event", event: "signup" } })).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("c2 concurrent opens", () => {
  test("of a never-seen report run ClickHouse once", async () => {
    hold();
    const opens = Promise.all([query(), query(), query()]);
    await waitFor(() => runs === 1);
    release();
    const results = await opens;
    expect(results.map((result) => result.kind === "trend" && result.totals.visitors)).toEqual([1, 1, 1]);
    expect(runs).toBe(1);
  });

  test("of a stale report start one recompute", async () => {
    await query();
    clock = later(30);
    hold();
    const results = await Promise.all([query(), query(), query()]);
    expect(results.map((result) => [result.kind === "trend" && result.totals.visitors, result.refreshing])).toEqual([
      [1, true],
      [1, true],
      [1, true],
    ]);
    release();
    await app.settled();
    expect(runs).toBe(2);
  });

  test("while a recompute is running, later opens within 30 s say so and start none", async () => {
    await query();
    clock = later(20);
    hold();
    await query();
    await waitFor(() => runs === 2);
    clock = later(30);
    expect(await query()).toMatchObject({ totals: { visitors: 1 }, refreshing: true });
    release();
    await app.settled();
    expect(runs).toBe(2);
  });
});

test("a failed recompute keeps the last result, stops saying refreshing and waits a minute to retry", async () => {
  await query();
  clock = later(30);
  failNext = true;
  await query();
  await app.settled();
  expect(await query()).toMatchObject({ totals: { visitors: 1 }, computedAt: "2026-11-03T04:00:00.000Z", refreshing: false });
  clock = later(30 + 60);
  expect(await query()).toMatchObject({ totals: { visitors: 1 }, refreshing: false });
  clock = later(30 + 61);
  expect(await query()).toMatchObject({ totals: { visitors: 3 }, computedAt: "2026-11-03T04:01:31.000Z", refreshing: false });
});

describe("snapshots leave with their data", () => {
  test("deleting a site removes its snapshots, and a recompute in flight does not bring one back", async () => {
    await query();
    clock = later(30);
    hold();
    await query();
    await waitFor(() => runs === 2);
    await owner().call("deleteSite", { siteId });
    expect(await snapshotCount()).toBe(0);
    release();
    await app.settled();
    expect(await snapshotCount()).toBe(0);
  });

  test("deleting the org removes its snapshots", async () => {
    await query();
    expect(await snapshotCount()).toBe(1);
    await owner().call("deleteOrg", { confirmName: "Shop Co" });
    expect(await snapshotCount()).toBe(0);
  });

  test("the minute sweep drops snapshots idle for 7 days and windows past the plan's retention", async () => {
    await query({ range: { from: "2024-10-01", to: "2024-10-31" } });
    await query({ range: { from: "2024-10-20", to: "2024-10-31" } });
    await query();
    clock = later(6 * 86_400);
    await query();
    const windowStarts = async () =>
      (await app.db.select({ windowStart: reportSnapshots.windowStart }).from(reportSnapshots).where(eq(reportSnapshots.siteId, siteId)))
        .map((row) => row.windowStart.toISOString())
        .sort();
    // Trial retention is 760 days: at 2026-11-09 04:00Z the pipeline has deleted events before 2024-10-10 04:00Z.
    expect(await pruneSnapshots(app.db, clock)).toBe(1);
    expect(await windowStarts()).toEqual(["2024-10-19T16:00:00.000Z", "2026-11-02T16:00:00.000Z", "2026-11-08T16:00:00.000Z"]);
    expect(await pruneSnapshots(app.db, later(7 * 86_400 + 1))).toBe(2);
    expect(await windowStarts()).toEqual(["2026-11-08T16:00:00.000Z"]);
  });
});

function rowsOf<Row>(result: unknown): Row[] {
  return Array.isArray(result) ? (result as Row[]) : ((result as { rows: Row[] }).rows ?? []);
}

async function waitFor(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !condition(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
  expect(condition()).toBe(true);
}
