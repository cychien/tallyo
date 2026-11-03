import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";

import { analyticsClickHouse } from "../analytics/index.js";
import { sites } from "../schema/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { Seed } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, testClickHouse } from "../test/clickhouse.js";

/**
 * Saved reports and dashboards through the real server and a real ClickHouse: the `query` tool,
 * a saved report that outlives its goal (A11), and a dashboard of saved reports.
 */
let app: TestApp;
let orgId: string;
let siteId: string;

beforeAll(async () => {
  const ch = await testClickHouse();
  const pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  app = await startApp({ analytics: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")) });
  await addUsers(app.db, { id: "owner", email: "owner@x.test" });
  orgId = (await app.as("owner").call("createOrg", { name: "Shop Co" })).id;
  siteId = (await app.as("owner", orgId).call("createSite", { name: "Shop", domain: "shop.example.com" })).id;
  const [row] = await app.db.select({ chId: sites.chId }).from(sites).where(eq(sites.id, siteId));
  const now = Date.now();
  const at = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();
  const seed = new Seed(row!.chId);
  seed.visit({ who: "v1", at: at(120), channel: "Paid Search", referrer: "google.com", events: [{ path: "/" }, { name: "signup" }] });
  seed.visit({ who: "v2", at: at(90), events: [{ path: "/pricing" }] });
  await seed.write(pipeline);
}, 60_000);

afterAll(() => app?.close());

test("the query tool answers for the site, as the UI and an agent call it", async () => {
  const result = await app.as("owner", orgId).call("query", {
    siteId,
    range: { last: "7d" },
    report: { kind: "ranking", dimension: "channel", metrics: ["visitors", "sessions"], sort: "visitors" },
  });
  expect(result).toMatchObject({
    kind: "ranking",
    rows: [
      { value: "Direct", values: { visitors: 1, sessions: 1 } },
      { value: "Paid Search", values: { visitors: 1, sessions: 1 } },
    ],
  });
});

test("A11 a saved report that used a deleted goal still runs and names the goal under issues", async () => {
  const owner = app.as("owner", orgId);
  const goal = await owner.call("createGoal", { siteId, name: "Signup", match: { kind: "event", event: "signup" } });
  const report = await owner.call("saveReport", {
    siteId,
    name: "Signups this week",
    definition: { range: { last: "7d" }, report: { kind: "trend", interval: "day", metrics: ["visitors", { goal: goal.id, measure: "conversions" }] } },
  });
  const before = await owner.call("runReport", { siteId, reportId: report.id });
  expect(before.kind === "trend" && before.totals).toEqual({ visitors: 2, [`goal:${goal.id}:conversions`]: 1 });
  expect(before.issues).toEqual([]);

  await owner.call("deleteGoal", { siteId, goalId: goal.id });
  const after = await owner.call("runReport", { siteId, reportId: report.id });
  expect(after.issues).toEqual([{ kind: "goal_deleted", goalId: goal.id, goalName: "Signup" }]);
  expect(after.kind === "trend" && after.totals).toEqual({ visitors: 2, [`goal:${goal.id}:conversions`]: null });
  expect(await owner.call("listGoals", { siteId })).toEqual([]);
});

test("a saved report reads its site like the query tool, so a currency change refreshes an open report", async () => {
  const owner = app.as("owner", orgId);
  const report = await owner.call("saveReport", { siteId, name: "Revenue", definition: { range: { last: "7d" }, report: { kind: "trend", metrics: ["revenue"] } } });
  const tagsOf = async (action: string, input: unknown) => {
    const response = await app.fetch(
      new Request(`http://app.test/_parlor/actions/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-test-user": "owner", "x-tallyo-org": orgId },
        body: JSON.stringify(input),
      }),
    );
    return ((await response.json()) as { tags: string[][] }).tags.map((tag) => tag.join(":"));
  };
  const queryTags = await tagsOf("query", { siteId, range: { last: "7d" }, report: { kind: "trend", metrics: ["revenue"] } });
  const reportTags = await tagsOf("runReport", { siteId, reportId: report.id });
  expect(queryTags).toContain("sites");
  expect(reportTags).toContain("sites");
});

test("dashboards list saved reports in order; a deleted report leaves an empty slot", async () => {
  const owner = app.as("owner", orgId);
  const first = await owner.call("saveReport", { siteId, name: "Channels", definition: { range: { last: "30d" }, report: { kind: "ranking", dimension: "channel", metrics: ["visitors"] } } });
  const second = await owner.call("saveReport", { siteId, name: "Visitors", definition: { range: { last: "30d" }, report: { kind: "trend", metrics: ["visitors"] } } });
  const dashboard = await owner.call("saveDashboard", { siteId, name: "Main", range: { last: "30d" }, widgets: [{ reportId: second.id }, { reportId: first.id, size: "l" }] });
  expect(dashboard.widgets.map((widget) => [widget.report?.name, widget.size])).toEqual([["Visitors", "m"], ["Channels", "l"]]);
  await owner.call("deleteReport", { siteId, reportId: first.id });
  const reread = await owner.call("getDashboard", { siteId, dashboardId: dashboard.id });
  expect(reread.widgets.map((widget) => widget.report?.name ?? null)).toEqual(["Visitors", null]);
  expect(await owner.call("runReport", { siteId, reportId: second.id, range: { last: "7d" } })).toMatchObject({ kind: "trend", totals: { visitors: 2 } });
});

test("discovery lists event names and suggests values for filters", async () => {
  const owner = app.as("owner", orgId);
  expect(await owner.call("listEventNames", { siteId })).toEqual([
    { name: "$pageview", events: 2 },
    { name: "signup", events: 1 },
  ]);
  expect(await owner.call("suggestValues", { siteId, dimension: "channel", prefix: "paid s" })).toEqual([
    { name: "Paid Shopping", events: 0 },
    { name: "Paid Search", events: 0 },
    { name: "Paid Social", events: 0 },
  ]);
  expect(await owner.call("suggestValues", { siteId, dimension: "page", prefix: "/p" })).toEqual([{ name: "/pricing", events: 1 }]);
});
