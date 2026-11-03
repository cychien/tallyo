import { describe, expect, test } from "vitest";

import { siteHandle } from "../../test/analytics-seed.js";
import { type ReportDefinitionInput, reportDefinitionSchema } from "../model.js";
import { resolveQuery } from "../resolve.js";
import { compileRanking, compileTrend, readsSessionHours } from "./reports.js";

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
