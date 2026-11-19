import { beforeAll, describe, expect, test } from "vitest";

import { Seed, siteHandle } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, testClickHouse } from "../test/clickhouse.js";
import type { GoalId } from "../tenancy/index.js";
import { analyticsClickHouse } from "./clickhouse.js";
import type { AnalyticsDeps } from "./engine.js";
import { type ExperimentSpecInput, experimentSpecSchema, experimentWindow, runExperiment } from "./experiment.js";
import type { GoalRecord } from "./resolve.js";

const SITE = 47;
const NOW = new Date("2026-11-20T04:00:00Z");
const WINDOW = { start: new Date("2026-11-01T00:00:00+08:00"), end: new Date("2026-11-11T00:00:00+08:00") };
const SIGNUP = "goal_xsignup1" as GoalId;
const GONE = "goal_xgone001" as GoalId;
const GOALS = new Map<GoalId, GoalRecord>([
  [SIGNUP, { id: SIGNUP, name: "Signup", matcher: { kind: "event", event: "signup", where: [] }, deletedAt: null }],
  [GONE, { id: GONE, name: "Old", matcher: { kind: "event", event: "old", where: [] }, deletedAt: new Date("2026-10-01T00:00:00Z") }],
]);
const SPRING = "/blog/spring";

let deps: AnalyticsDeps;

beforeAll(async () => {
  const ch = await testClickHouse();
  const pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  const seed = new Seed(SITE);
  const article = (after = 0) => ({ path: SPRING, after });
  // ann: Threads, signs up. ben: Threads, does not.
  seed.visit({ who: "ann", at: "2026-11-02T10:00:00+08:00", referrer: "threads.net", events: [article(), { name: "signup", after: 3 }] });
  seed.visit({ who: "ben", at: "2026-11-03T10:00:00+08:00", referrer: "threads.net", events: [article()] });
  // cara: Facebook, signs up twice. dan: Facebook on another article, outside the shared condition.
  seed.visit({ who: "cara", at: "2026-11-02T11:00:00+08:00", referrer: "facebook.com", events: [article(), { name: "signup", after: 2 }, { name: "signup", after: 10 }] });
  seed.visit({ who: "dan", at: "2026-11-04T10:00:00+08:00", referrer: "facebook.com", landing: "/blog/other", events: [{ path: "/blog/other" }, { name: "signup", after: 1 }] });
  // eve: Threads with a LINE utm_source, matching the first and the third arm: the first wins.
  seed.visit({ who: "eve", at: "2026-11-05T10:00:00+08:00", referrer: "threads.net", utm: { source: "line" }, events: [article(), { name: "signup", after: 4 }] });
  // fay: Facebook first, LINE four days later, signs up then: she stays in the Facebook arm.
  seed.visit({ who: "fay", at: "2026-11-02T12:00:00+08:00", referrer: "facebook.com", events: [article()] });
  seed.visit({ who: "fay", at: "2026-11-06T12:00:00+08:00", utm: { source: "line" }, events: [article(), { name: "signup", after: 1 }] });
  // gus: signs up before his LINE visit, which is no conversion.
  seed.visit({ who: "gus", at: "2026-11-01T09:00:00+08:00", events: [{ path: "/" }, { name: "signup", after: 1 }] });
  seed.visit({ who: "gus", at: "2026-11-07T09:00:00+08:00", utm: { source: "line" }, events: [article()] });
  // hal: Threads on a phone, signs up on a laptop after logging in on both.
  seed.visit({ who: "hal-phone", at: "2026-11-08T09:00:00+08:00", referrer: "threads.net", events: [article()] });
  seed.identify("hal-phone", "hal", "2026-11-08T09:01:00+08:00");
  seed.visit({ who: "hal", anon: "hal-laptop", at: "2026-11-09T21:00:00+08:00", events: [{ path: "/" }, { name: "signup", after: 1 }] });
  // ivy: LINE on the window's last evening, signs up after it closed.
  seed.visit({ who: "ivy", at: "2026-11-10T23:00:00+08:00", utm: { source: "line" }, events: [article()] });
  seed.visit({ who: "ivy", at: "2026-11-11T01:00:00+08:00", events: [{ path: "/" }, { name: "signup", after: 1 }] });
  // jon: Mia's tracked link; kim: the features page, then pricing, then signs up.
  seed.visit({ who: "jon", at: "2026-11-03T15:00:00+08:00", link: "lnk_mia0000001", events: [article(), { name: "signup", after: 2 }] });
  seed.visit({ who: "kim", at: "2026-11-04T15:00:00+08:00", events: [{ path: "/features" }, { path: "/pricing", after: 1 }, { name: "signup", after: 2 }] });
  await seed.write(pipeline);
  deps = {
    clickhouse: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")),
    goals: async (_, ids) => ids.flatMap((id) => (GOALS.get(id) ? [GOALS.get(id)!] : [])),
    links: async () => ({ links: [{ id: "lnk_mia0000001", name: "Mia", ownerId: "own_mia000001", ownerName: "Mia", tags: ["網紅"] }] }),
    now: () => NOW,
  };
}, 60_000);

function run(input: ExperimentSpecInput) {
  return runExperiment(deps, siteHandle(SITE), experimentSpecSchema.parse(input), WINDOW, "day");
}

const PLATFORMS = {
  shared: [{ dimension: "landing_page", op: "is", values: [SPRING] }],
  arms: [
    { label: "Threads", filters: [{ dimension: "referrer", op: "is", values: ["threads.net"] }] },
    { label: "Facebook", filters: [{ dimension: "referrer", op: "is", values: ["facebook.com"] }] },
    { label: "LINE", filters: [{ dimension: "utm_source", op: "is", values: ["line"] }] },
  ],
} as const satisfies Partial<ExperimentSpecInput>;

describe("experiments", () => {
  test("a rate: each person in the arm of their first exposure, converting after it and within the window", async () => {
    const result = await run({ ...PLATFORMS, metric: { goal: SIGNUP }, measure: "rate" });
    expect(result.range).toEqual({ from: "2026-11-01", to: "2026-11-10", timezone: "Asia/Taipei" });
    // Threads: ann, ben, eve (also LINE), hal (merged) = 4, of whom ann, eve, hal sign up.
    // Facebook: cara, fay (LINE later) = 2, both sign up. LINE: gus (signed up before), ivy (after the window) = 2, none.
    expect(result.arms.map(({ label, exposed, converted, conversions, value }) => ({ label, exposed, converted, conversions, value }))).toEqual([
      { label: "Threads", exposed: 4, converted: 3, conversions: 3, value: 0.75 },
      { label: "Facebook", exposed: 2, converted: 2, conversions: 3, value: 1 },
      { label: "LINE", exposed: 2, converted: 0, conversions: 0, value: 0 },
    ]);
    // Cumulative by the day each person was exposed.
    expect(result.arms[0]!.series.map((point) => point.value)).toEqual([null, 1, 0.5, 0.5, 2 / 3, 2 / 3, 2 / 3, 0.75, 0.75, 0.75]);
  });

  test("a count: the metric's events after exposure", async () => {
    const result = await run({ ...PLATFORMS, metric: { match: { kind: "event", event: "signup" } }, measure: "count" });
    expect(result.arms.map((arm) => arm.value)).toEqual([3, 3, 0]);
    expect(result.arms[1]!.series.map((point) => point.value)).toEqual([0, 3, 3, 3, 3, 3, 3, 3, 3, 3]);
  });

  test("by the hour, the series runs from the hour the window starts in to the one it ends in", async () => {
    const window = { start: new Date("2026-11-02T09:30:00+08:00"), end: new Date("2026-11-02T13:30:00+08:00") };
    const spec = experimentSpecSchema.parse({ ...PLATFORMS, metric: { match: { kind: "event", event: "signup" } }, measure: "count" });
    const result = await runExperiment(deps, siteHandle(SITE), spec, window, "hour");
    expect(result.arms[1]!.series).toEqual([
      { bucket: "2026-11-02T09:00", value: 0 },
      { bucket: "2026-11-02T10:00", value: 0 },
      { bucket: "2026-11-02T11:00", value: 2 },
      { bucket: "2026-11-02T12:00", value: 2 },
      { bucket: "2026-11-02T13:00", value: 2 },
    ]);
    expect(result.arms[0]!.series.map((point) => point.value)).toEqual([0, 1, 1, 1, 1]);
  });

  test("by the week, buckets start on Monday", async () => {
    const spec = experimentSpecSchema.parse({ ...PLATFORMS, metric: { match: { kind: "event", event: "signup" } }, measure: "count" });
    const result = await runExperiment(deps, siteHandle(SITE), spec, WINDOW, "week");
    expect(result.arms[1]!.series).toEqual([
      { bucket: "2026-10-26", value: 0 },
      { bucket: "2026-11-02", value: 3 },
      { bucket: "2026-11-09", value: 3 },
    ]);
  });

  test("link owner and event-level conditions, evaluated on the exposing event", async () => {
    const result = await run({
      metric: { goal: SIGNUP },
      measure: "rate",
      arms: [
        { label: "Mia", filters: [{ dimension: "link_owner", op: "is", values: ["own_mia000001"] }] },
        { label: "Pricing", filters: [{ dimension: "page", op: "is", values: ["/pricing"] }] },
        { label: "Features", filters: [{ dimension: "page", op: "is", values: ["/features"] }] },
      ],
    });
    // jon came through Mia's link; kim saw features a minute before pricing, so features is her arm.
    expect(result.arms.map((arm) => [arm.exposed, arm.converted])).toEqual([[1, 1], [0, 0], [1, 1]]);
  });

  test("a deleted goal answers with the issue and no numbers", async () => {
    const result = await run({ ...PLATFORMS, metric: { goal: GONE }, measure: "rate" });
    expect(result.issues).toEqual([{ kind: "goal_deleted", goalId: GONE, goalName: "Old" }]);
    expect(result.arms.map((arm) => arm.exposed)).toEqual([0, 0, 0]);
  });

  test("one arm against the site average: everyone matching the shared conditions, in the arm or not", async () => {
    const spec: ExperimentSpecInput = { shared: PLATFORMS.shared, arms: [PLATFORMS.arms[0]], metric: { goal: SIGNUP }, measure: "rate" };
    expect(experimentSpecSchema.safeParse(spec).success).toBe(false);
    const result = await run({ ...spec, baseline: true });
    expect(result.arms.map(({ exposed, converted }) => ({ exposed, converted }))).toEqual([{ exposed: 4, converted: 3 }]);
    // Landed on the article: ann, ben, cara, eve, fay, gus (signed up before), hal, ivy (after the window), jon; dan and kim did not.
    expect(result.baseline).toMatchObject({ label: "", exposed: 9, converted: 6, conversions: 7, value: 6 / 9 });
    expect((await run({ ...PLATFORMS, metric: { goal: SIGNUP }, measure: "rate" })).baseline).toBeNull();
  });

  test("a report range clips the run to the days both cover, and nothing when they don't meet", () => {
    const site = siteHandle(SITE);
    const now = new Date("2026-11-08T04:00:00Z");
    const running = { start: new Date("2026-11-01T09:30:00+08:00"), end: now };
    expect(experimentWindow(site, running, { last: "7d" }, now)).toEqual({
      dates: { from: "2026-11-02", to: "2026-11-08", timezone: "Asia/Taipei" },
      window: { start: new Date("2026-11-02T00:00:00+08:00"), end: now },
    });
    expect(experimentWindow(site, running, { last: "30d" }, now).window).toEqual(running);
    const ended = { start: running.start, end: new Date("2026-11-05T12:00:00+08:00") };
    expect(experimentWindow(site, ended, { preset: "yesterday" }, now).window).toBeNull();
  });
});
