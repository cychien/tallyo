import { describe, expect, it } from "vitest";

import { carriedGroups, groupFilters, groupOfValue, MAX_COMPARED, sameGroup, sourcesSearchSchema, utmComparison, withGroups, withoutDimension } from "./search.js";

describe("sourcesSearchSchema", () => {
  it("reads a comparison from the URL", () => {
    expect(
      sourcesSearchSchema.parse({
        mode: "free",
        by: "campaign",
        pick: ["1111"],
        groups: [{ name: "LINE", filters: [{ dimension: "utm_source", op: "is", values: ["line"] }] }],
        baseline: true,
      }),
    ).toEqual({
      mode: "free",
      by: "campaign",
      pick: ["1111"],
      groups: [{ name: "LINE", filters: [{ dimension: "utm_source", op: "is", values: ["line"] }] }],
      baseline: true,
    });
  });

  it("drops what it cannot read instead of failing the page", () => {
    expect(sourcesSearchSchema.parse({ mode: "table", by: "country", pick: "x", groups: [{ filters: [] }], baseline: "yes" })).toEqual({});
  });

  it("leaves out everything not given, so the ranking's top values are compared", () => {
    expect(sourcesSearchSchema.parse({})).toEqual({});
  });
});

describe("groups", () => {
  const ig = groupOfValue("utm_source", "ig");

  it("are the same when they match the same visits, whatever their names or order", () => {
    const both = { filters: [{ dimension: "utm_source" as const, op: "is" as const, values: ["line"] }, { dimension: "utm_medium" as const, op: "is" as const, values: ["oa"] }] };
    expect(sameGroup({ name: "LINE", filters: [...both.filters].reverse() }, both)).toBe(true);
    expect(sameGroup(ig, groupOfValue("source", "ig"))).toBe(false);
  });

  it("are added once each, up to the most a comparison holds", () => {
    const many = Array.from({ length: MAX_COMPARED + 2 }, (_, index) => groupOfValue("campaign", `c${index}`));
    expect(withGroups([ig], [ig, groupOfValue("utm_source", "fb")])).toEqual([ig, groupOfValue("utm_source", "fb")]);
    expect(withGroups([], many)).toHaveLength(MAX_COMPARED);
  });

  it("carry the checked values into the free comparison first, then what it held", () => {
    expect(carriedGroups("campaign", ["1111", "autumn"], [ig, groupOfValue("campaign", "1111")])).toEqual([
      groupOfValue("campaign", "1111"),
      groupOfValue("campaign", "autumn"),
      ig,
    ]);
  });

  it("replace the page's filter on their own dimension and keep the others", () => {
    const page = [
      { dimension: "utm_source" as const, op: "is" as const, values: ["fb"] },
      { dimension: "country" as const, op: "is" as const, values: ["TW"] },
    ];
    expect(groupFilters(page, ig)).toEqual([page[1], ...ig.filters]);
    expect(withoutDimension(page, "utm_source")).toEqual([page[1]]);
  });
});

describe("utmComparison", () => {
  it("groups a saved URL by its campaign and checks it", () => {
    expect(utmComparison({ source: "fb", medium: "cpc", campaign: "autumn_sale" })).toEqual({ mode: "group", by: "campaign", pick: ["autumn_sale"] });
  });

  it("falls back to the next field that says most", () => {
    expect(utmComparison({ source: "newsletter", medium: "email" })).toEqual({ mode: "group", by: "utm_source", pick: ["newsletter"] });
    expect(utmComparison({ content: "banner" })).toEqual({ mode: "group", by: "utm_content", pick: ["banner"] });
    expect(utmComparison({})).toBeNull();
  });
});
