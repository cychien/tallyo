import { describe, expect, it } from "vitest";

import type { MetricKey } from "../../../analytics/index.js";
import { sourceColumns, sourceQueryMetrics } from "./metrics.js";

const goal = (id: string, measure: "conversions" | "rate") => `goal:${id}:${measure}` as MetricKey;

describe("sourceColumns", () => {
  it("shows what a source brings in and per visitor when the site sells", () => {
    expect(sourceColumns("visitors", { hasRevenue: true, goalId: "g1" })).toEqual(["visitors", "revenue", "revenue_per_visitor"]);
    expect(sourceColumns("revenue", { hasRevenue: false, goalId: "g1" })).toEqual(["visitors", "revenue", "revenue_per_visitor"]);
  });

  it("shows the ranked goal, else the first pinned goal on a site without revenue, else the bounce rate", () => {
    expect(sourceColumns(goal("g2", "conversions"), { hasRevenue: true, goalId: "g1" })).toEqual(["visitors", goal("g2", "conversions"), goal("g2", "rate")]);
    expect(sourceColumns("visitors", { hasRevenue: false, goalId: "g1" })).toEqual(["visitors", goal("g1", "conversions"), goal("g1", "rate")]);
    expect(sourceColumns("visitors", { hasRevenue: false, goalId: undefined })).toEqual(["visitors", "bounce_rate"]);
  });

  it("asks for every column it may pick", () => {
    const asked = sourceQueryMetrics(goal("g2", "conversions"), "g1");
    for (const options of [{ hasRevenue: true, goalId: "g1" }, { hasRevenue: false, goalId: "g1" }, { hasRevenue: false, goalId: undefined }]) {
      for (const sort of ["visitors", "revenue", goal("g2", "conversions")] as MetricKey[]) {
        expect(sourceQueryMetrics(sort, options.goalId)).toEqual(expect.arrayContaining([...sourceColumns(sort, options)]));
      }
    }
    expect(asked.length).toBeLessThanOrEqual(16);
  });
});
