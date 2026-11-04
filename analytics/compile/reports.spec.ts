import { describe, expect, test } from "vitest";

import { siteHandle } from "../../test/analytics-seed.js";
import type { GoalId } from "../../tenancy/index.js";
import type { Matcher } from "../matcher.js";
import { type ReportDefinitionInput, reportDefinitionSchema } from "../model.js";
import { type GoalRecord, resolveQuery } from "../resolve.js";
import { compileFunnel } from "./funnel.js";
import { compileRanking, compileTrend, readsConversionEvents, readsSessionHours } from "./reports.js";

const NOW = new Date("2026-11-01T04:00:00Z");
const TREND: ReportDefinitionInput["report"] = { kind: "trend", interval: "day", metrics: ["visitors", "sessions", "pageviews", "revenue"] };

function visitSource(input: ReportDefinitionInput, timezone = "Asia/Taipei") {
  const query = resolveQuery(siteHandle(1, timezone), reportDefinitionSchema.parse(input), new Map(), NOW);
  const report = query.report;
  const text =
    report.kind === "trend" ? compileTrend({ ...query, report }).text : report.kind === "ranking" ? compileRanking({ ...query, report }).text : "";
  return { hourly: readsSessionHours(query), readsSessionHours: text.includes("site_session_hours(") };
}

describe("the visit side reads session_hours exactly when the answer is the same as from the events", () => {
  test.each([
    ["no filters", { range: { last: "30d" }, report: TREND }],
    ["a session-level and a geo filter", { range: { last: "30d" }, filters: [{ dimension: "channel", op: "is", values: ["Email"] }, { dimension: "country", op: "is", values: ["TW"] }], report: TREND }],
    ["a geo ranking", { range: { last: "30d" }, report: { kind: "ranking", dimension: "city", metrics: ["visitors", "revenue"] } }],
    ["a first-touch ranking", { range: { last: "30d" }, attribution: "first_touch", report: { kind: "ranking", dimension: "campaign", metrics: ["visitors", "revenue"] } }],
  ] satisfies [string, ReportDefinitionInput][])("%s in Asia/Taipei", (_, input) => {
    expect(visitSource(input)).toEqual({ hourly: true, readsSessionHours: true });
  });

  test.each([
    ["a page filter", { range: { last: "30d" }, filters: [{ dimension: "page", op: "contains", values: ["pricing"] }], report: TREND }],
    ["an event filter", { range: { last: "30d" }, filters: [{ dimension: "event", op: "is", values: ["signup"] }], report: TREND }],
    ["a hostname filter", { range: { last: "30d" }, filters: [{ dimension: "hostname", op: "is", values: ["shop.example.com"] }], report: TREND }],
    ["a property filter", { range: { last: "30d" }, filters: [{ dimension: { property: "plan" }, op: "is", values: ["pro"] }], report: TREND }],
    ["a page ranking", { range: { last: "30d" }, report: { kind: "ranking", dimension: "page", metrics: ["visitors"] } }],
    ["a property ranking", { range: { last: "30d" }, report: { kind: "ranking", dimension: { property: "plan" }, metrics: ["visitors"] } }],
  ] satisfies [string, ReportDefinitionInput][])("%s reads the events", (_, input) => {
    expect(visitSource(input)).toEqual({ hourly: false, readsSessionHours: false });
  });

  test("a half-hour timezone reads the events", () => {
    expect(visitSource({ range: { last: "30d" }, report: TREND }, "Asia/Kolkata")).toEqual({ hourly: false, readsSessionHours: false });
  });

  test("whole-hour offsets are checked at every local midnight, not only at the window's ends", () => {
    // Lord Howe Island is +11 in its summer and +10:30 in its winter.
    const year: ReportDefinitionInput = { range: { from: "2025-11-01", to: "2026-10-31" }, report: TREND };
    const summer: ReportDefinitionInput = { range: { from: "2025-11-01", to: "2025-11-30" }, report: TREND };
    expect(visitSource(year, "Australia/Lord_Howe").hourly).toBe(false);
    expect(visitSource(summer, "Australia/Lord_Howe").hourly).toBe(true);
    expect(visitSource({ range: { from: "2026-03-01", to: "2026-03-31" }, report: TREND }, "America/New_York").hourly).toBe(true);
  });
});

const goal = (id: string, matcher: Matcher): [GoalId, GoalRecord] => [id as GoalId, { id: id as GoalId, name: id, matcher, deletedAt: null }];
const GOALS = new Map([
  goal("goal_signup", { kind: "event", event: "signup", where: [] }),
  goal("goal_proplan", { kind: "event", event: "purchase", where: [{ property: "plan", op: "is", values: ["pro"] }] }),
  goal("goal_pricing", { kind: "pageview", path: "/pricing*", where: [] }),
  goal("goal_anypageview", { kind: "event", event: "$pageview", where: [] }),
]);

function conversionSource(input: ReportDefinitionInput) {
  const query = resolveQuery(siteHandle(1), reportDefinitionSchema.parse(input), GOALS, NOW);
  const report = query.report;
  const text =
    report.kind === "trend" ? compileTrend({ ...query, report }).text : report.kind === "ranking" ? compileRanking({ ...query, report }).text : compileFunnel({ ...query, report }).text;
  return { eligible: readsConversionEvents(query), readsConversionEvents: text.includes("site_conversion_events(") };
}

describe("the conversion side reads conversion_events exactly when no goal can match a pageview", () => {
  test.each([
    ["orders only", { range: { last: "30d" }, report: TREND }],
    ["an event goal and orders", { range: { last: "30d" }, report: { ...TREND, metrics: ["visitors", "revenue", { goal: "goal_signup", measure: "rate" }] } }],
    ["a goal with a property condition, filtered by a page", { range: { last: "30d" }, filters: [{ dimension: "page", op: "contains", values: ["pricing"] }], report: { kind: "ranking", dimension: { property: "plan" }, metrics: ["visitors", { goal: "goal_proplan", measure: "conversions" }] } }],
    ["a first-touch ranking", { range: { last: "30d" }, attribution: "first_touch", report: { kind: "ranking", dimension: "campaign", metrics: ["visitors", "revenue"] } }],
  ] satisfies [string, ReportDefinitionInput][])("%s", (_, input) => {
    expect(conversionSource(input)).toEqual({ eligible: true, readsConversionEvents: true });
  });

  test.each([
    ["a pageview goal", { range: { last: "30d" }, report: { ...TREND, metrics: ["revenue", { goal: "goal_signup", measure: "rate" }, { goal: "goal_pricing", measure: "rate" }] } }],
    ["an event goal on $pageview", { range: { last: "30d" }, report: { kind: "ranking", dimension: "channel", metrics: ["visitors", { goal: "goal_anypageview", measure: "conversions" }] } }],
  ] satisfies [string, ReportDefinitionInput][])("%s reads the events", (_, input) => {
    expect(conversionSource(input)).toEqual({ eligible: false, readsConversionEvents: false });
  });
});

type FunnelSteps = Extract<ReportDefinitionInput["report"], { kind: "funnel" }>["steps"];

function funnelSources(steps: FunnelSteps, extra: Partial<Extract<ReportDefinitionInput["report"], { kind: "funnel" }>> = {}, filters: ReportDefinitionInput["filters"] = [], attribution: ReportDefinitionInput["attribution"] = "last_non_direct") {
  const query = resolveQuery(siteHandle(1), reportDefinitionSchema.parse({ range: { last: "30d" }, filters, attribution, report: { kind: "funnel", steps, ...extra } }), GOALS, NOW);
  const report = query.report;
  if (report.kind !== "funnel") throw new Error("not a funnel");
  const text = compileFunnel({ ...query, report }).text;
  return {
    events: text.includes("site_events("),
    conversionEvents: text.includes("site_conversion_events("),
    creditJoin: text.includes("ASOF LEFT JOIN"),
  };
}

const PRICING_STEP = { match: { kind: "pageview", path: "/pricing" } } as const;

describe("a funnel reads every step's rows in one scan, from conversion_events exactly when no step can match a pageview", () => {
  test("a pageview first step reads the events only", () => {
    expect(funnelSources([PRICING_STEP, { goal: "goal_signup" }, { match: { kind: "event", event: "purchase" } }])).toEqual({ events: true, conversionEvents: false, creditJoin: false });
  });

  test("event steps read conversion_events only", () => {
    expect(funnelSources([{ goal: "goal_signup" }, { match: { kind: "event", event: "purchase" } }])).toEqual({ events: false, conversionEvents: true, creditJoin: false });
  });

  test("an event step on the first step's event reads conversion_events too", () => {
    expect(funnelSources([{ goal: "goal_signup" }, { match: { kind: "event", event: "signup" } }])).toEqual({ events: false, conversionEvents: true, creditJoin: false });
  });

  test("a later pageview step reads the events", () => {
    expect(funnelSources([{ goal: "goal_signup" }, { match: { kind: "pageview", path: "/thanks" } }])).toEqual({ events: true, conversionEvents: false, creditJoin: false });
  });

  test("a later step that is the pageview goal reads the events", () => {
    expect(funnelSources([{ match: { kind: "event", event: "purchase" } }, { goal: "goal_pricing" }])).toEqual({ events: true, conversionEvents: false, creditJoin: false });
  });
});

describe("a funnel credits step 1 only when something is credited", () => {
  const steps: FunnelSteps = [PRICING_STEP, { goal: "goal_signup" }];

  test("no breakdown and no attributed filter: no credit join", () => {
    expect(funnelSources(steps, {}, [{ dimension: "page", op: "contains", values: ["pricing"] }]).creditJoin).toBe(false);
  });

  test("a channel breakdown under last non-direct joins the touches", () => {
    expect(funnelSources(steps, { breakdown: "channel" }).creditJoin).toBe(true);
  });

  test("a country filter under last non-direct joins the touches", () => {
    expect(funnelSources(steps, {}, [{ dimension: "country", op: "is", values: ["TW"] }]).creditJoin).toBe(true);
  });

  test("a breakdown under the converting session reads its own row", () => {
    expect(funnelSources(steps, { breakdown: "channel" }, [], "converting_session").creditJoin).toBe(false);
  });
});
