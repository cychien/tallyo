import { describe, expect, it } from "vitest";

import type { ReportDefinitionInput } from "../../../analytics/index.js";
import { rangeLabel, reportCategory, reportConditions, rowLabels, searchPatchOf } from "./describe.js";

const ranking = (dimension: "source" | "channel" | "landing_page"): ReportDefinitionInput => ({
  range: { last: "30d" },
  report: { kind: "ranking", dimension, metrics: ["revenue"] },
});

describe("reportCategory", () => {
  it("files funnels under 漏斗分析", () => {
    expect(reportCategory({ range: { last: "30d" }, report: { kind: "funnel", steps: [{ goal: "goal_aaaaaa" }, { goal: "goal_bbbbbb" }] } } as ReportDefinitionInput)).toBe("funnels");
  });

  it("files rankings over where visits come from under 來源分析, others under 數據分佈", () => {
    expect(reportCategory(ranking("source"))).toBe("sources");
    expect(reportCategory(ranking("channel"))).toBe("sources");
    expect(reportCategory(ranking("landing_page"))).toBe("distribution");
    expect(reportCategory(ranking("channel"), [{ title: "渠道排行", definition: ranking("channel"), view: "acquisition" }])).toBe("distribution");
  });

  it("files a trend narrowed to a source under 來源分析", () => {
    const trend: ReportDefinitionInput = { range: { last: "90d" }, report: { kind: "trend", metrics: ["revenue"] } };
    expect(reportCategory(trend)).toBe("distribution");
    expect(reportCategory({ ...trend, filters: [{ dimension: "channel", op: "is", values: ["Email"] }] })).toBe("sources");
  });
});

describe("conditions", () => {
  it("names ranges people can read", () => {
    expect(rangeLabel({ last: "14d" })).toBe("近 14 天");
    expect(rangeLabel({ preset: "this_year" })).toBe("今年");
    expect(rangeLabel({ from: "2026-11-01", to: "2026-11-11" })).toBe("11月1日 – 11月11日");
  });

  it("lists range, shape and filters with friendly values", () => {
    expect(reportConditions({ ...ranking("source"), filters: [{ dimension: "channel", op: "is", values: ["Email", "Direct"] }] })).toEqual([
      "近 30 天",
      "依來源",
      "渠道 是 電子報、直接造訪",
    ]);
  });
});

describe("rowLabels", () => {
  it("shows the domain only where a friendly source name and channel repeat", () => {
    const values = ["google.com · Organic Search", "google.com.tw · Organic Search", "google.com · Paid Search", "Direct"];
    const label = rowLabels("source", values);
    expect(values.map(label)).toEqual(["google.com", "google.com.tw", "Google", "直接造訪"]);
  });
});

describe("searchPatchOf", () => {
  it("carries ranges the pages can pick and keeps the page's own otherwise", () => {
    expect(searchPatchOf(ranking("source"))).toMatchObject({ range: "30d", filters: [] });
    expect(searchPatchOf({ ...ranking("source"), range: { last: "14d" } })).not.toHaveProperty("range");
    expect(searchPatchOf({ ...ranking("source"), range: { from: "2026-11-01", to: "2026-11-10" } })).toMatchObject({ range: "2026-11-01..2026-11-10" });
  });
});
