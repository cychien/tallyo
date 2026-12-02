import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";

import { analyticsClickHouse, type ReportDefinitionInput } from "../analytics/index.js";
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

test("several charts save as one report, each run on its own; replacing the definition replaces the first", async () => {
  const owner = app.as("owner", orgId);
  const channels: ReportDefinitionInput = { range: { last: "7d" }, report: { kind: "ranking", dimension: "channel", metrics: ["visitors"] } };
  const visitors: ReportDefinitionInput = { range: { last: "7d" }, report: { kind: "trend", interval: "hour", metrics: ["visitors"] } };
  const report = await owner.call("saveReport", { siteId, name: "This week", charts: [{ title: "渠道排行", definition: channels }, { title: "熱力圖", definition: visitors }] });
  expect(report.charts.map((chart) => chart.title)).toEqual(["渠道排行", "熱力圖"]);
  expect(report.definition.report).toMatchObject({ kind: "ranking", dimension: "channel" });
  expect(await owner.call("runReport", { siteId, reportId: report.id })).toMatchObject({ kind: "ranking" });
  expect(await owner.call("runReport", { siteId, reportId: report.id, chart: 1 })).toMatchObject({ kind: "trend", totals: { visitors: 2 } });
  await expect(owner.call("runReport", { siteId, reportId: report.id, chart: 2 })).rejects.toThrow(/2 chart/);

  const updated = await owner.call("updateReport", { siteId, reportId: report.id, definition: { range: { last: "30d" }, report: { kind: "ranking", dimension: "page", metrics: ["visitors"] } } });
  expect(updated.charts.map((chart) => [chart.title, chart.definition.report.kind === "ranking" ? chart.definition.report.dimension : "trend"])).toEqual([["渠道排行", "page"], ["熱力圖", "trend"]]);

  const single = await owner.call("saveReport", { siteId, name: "Only channels", charts: [{ title: "渠道排行", definition: channels }] });
  expect(single.charts.map((chart) => [chart.title, chart.definition.report.kind])).toEqual([["Only channels", "ranking"]]);
  await expect(owner.call("saveReport", { siteId, name: "Nothing" })).rejects.toThrow(/Invalid input/);
});

test("a chart keeps the card it was saved from, even alone, until its definition is replaced", async () => {
  const owner = app.as("owner", orgId);
  const countries: ReportDefinitionInput = { range: { last: "30d" }, report: { kind: "ranking", dimension: "country", metrics: ["visitors"] } };
  const pages: ReportDefinitionInput = { range: { last: "30d" }, report: { kind: "ranking", dimension: "page", metrics: ["visitors"] } };
  const report = await owner.call("saveReport", { siteId, name: "Map", charts: [{ title: "國家排行", definition: countries, view: "map" }] });
  expect(report.charts).toMatchObject([{ title: "國家排行", view: "map" }]);
  expect(await owner.call("runReport", { siteId, reportId: report.id })).toMatchObject({ kind: "ranking" });

  const both = await owner.call("saveReport", { siteId, name: "Both", charts: [{ title: "國家排行", definition: countries, view: "geo" }, { title: "頁面排行", definition: pages, view: "pages" }] });
  const updated = await owner.call("updateReport", { siteId, reportId: both.id, definition: pages });
  expect(updated.charts.map((chart) => chart.view)).toEqual([undefined, "pages"]);
  await expect(owner.call("saveReport", { siteId, name: "Bad", charts: [{ title: "x", definition: pages, view: "sidebar" as "pages" }] })).rejects.toThrow(/Invalid/);
});

test("a report of a funnel runs on the funnel as it is now, and goes with it", async () => {
  const owner = app.as("owner", orgId);
  const steps: Extract<ReportDefinitionInput["report"], { kind: "funnel" }>["steps"] = [{ match: { kind: "pageview", path: "/" } }, { match: { kind: "event", event: "signup" } }];
  const funnel = await owner.call("saveReport", { siteId, name: "Signup flow", definition: { range: { last: "30d" }, report: { kind: "funnel", steps } } });
  expect(funnel.funnelId).toBeNull();
  const report = await owner.call("saveReport", {
    siteId,
    name: "Paid search signups",
    funnelId: funnel.id,
    definition: { range: { last: "7d" }, filters: [{ dimension: "channel", op: "is", values: ["Paid Search"] }], report: { kind: "funnel", steps } },
  });
  expect(report.funnelId).toBe(funnel.id);
  expect(await owner.call("runReport", { siteId, reportId: report.id })).toMatchObject({ kind: "funnel", total: { counts: [1, 1] } });
  await expect(owner.call("saveReport", { siteId, name: "Of a report", funnelId: report.id, definition: { range: { last: "7d" }, report: { kind: "funnel", steps } } })).rejects.toThrow(/not a funnel/);

  const pricing = [steps[0]!, { match: { kind: "pageview", path: "/pricing" } }] satisfies typeof steps;
  await owner.call("updateReport", { siteId, reportId: funnel.id, definition: { range: { last: "30d" }, filters: [{ dimension: "country", op: "is", values: ["TW"] }], report: { kind: "funnel", steps: pricing, window: { days: 7 } } } });
  const listed = (await owner.call("listReports", { siteId })).find((saved) => saved.id === report.id)!;
  expect(listed.definition).toMatchObject({
    range: { last: "7d" },
    filters: [{ dimension: "country" }, { dimension: "channel" }],
    report: { kind: "funnel", steps: pricing, window: { days: 7 } },
  });
  expect(await owner.call("runReport", { siteId, reportId: report.id })).toMatchObject({ kind: "funnel", total: { counts: [1, 0] } });

  expect(await owner.call("deleteReport", { siteId, reportId: funnel.id })).toEqual({ deleted: funnel.id, alsoDeleted: [report.id] });
  expect((await owner.call("listReports", { siteId })).some((saved) => saved.id === report.id)).toBe(false);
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
    { name: "$pageview", events: 2, firstSeenAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/), lastSeenAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) },
    { name: "signup", events: 1, firstSeenAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/), lastSeenAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) },
  ]);
  expect(await owner.call("getSiteActivity", { siteId })).toMatchObject({ lastEventAt: expect.any(String), firstVisit: { country: "TW", page: "/" } });
  expect(await owner.call("suggestValues", { siteId, dimension: "channel", prefix: "paid s" })).toEqual([
    { name: "Paid Shopping", events: 0 },
    { name: "Paid Search", events: 0 },
    { name: "Paid Social", events: 0 },
  ]);
  expect(await owner.call("suggestValues", { siteId, dimension: "page", prefix: "/p" })).toEqual([{ name: "/pricing", events: 1 }]);
});
