import { describe, expect, it } from "vitest";

import type { ReportChart } from "../../../actions/reports.js";
import { fullRows, savedCardOf } from "./saved-card.js";

const ranking = (dimension: string, sort: string, range: object = { last: "30d" }): ReportChart["definition"] =>
  ({ range, report: { kind: "ranking", dimension, metrics: [sort, "visitors"], sort } }) as ReportChart["definition"];

describe("savedCardOf", () => {
  it("opens a card on the tab and metric it was saved on", () => {
    expect(savedCardOf({ title: "utm_medium 排行", definition: ranking("utm_medium", "revenue"), view: "acquisition" })?.state).toMatchObject({ acquisition: "utm", utm: "utm_medium", acquisitionMetric: "revenue" });
    expect(savedCardOf({ title: "活動排行", definition: ranking("campaign", "visitors"), view: "acquisition" })?.state).toMatchObject({ acquisition: "utm", utm: "campaign" });
    expect(savedCardOf({ title: "國家排行", definition: ranking("country", "visitors"), view: "map" })?.state).toMatchObject({ geo: "map" });
    expect(savedCardOf({ title: "國家排行", definition: ranking("country", "visitors"), view: "geo" })?.state).toMatchObject({ geo: "country" });
    expect(savedCardOf({ title: "作業系統排行", definition: ranking("os", "revenue"), view: "devices" })?.state).toMatchObject({ devices: "os", devicesMetric: "revenue" });
  });

  it("leaves a chart the card cannot show to the plain view", () => {
    expect(savedCardOf({ title: "渠道排行", definition: ranking("channel", "visitors") })).toBeNull();
    expect(savedCardOf({ title: "頁面排行", definition: ranking("country", "visitors"), view: "pages" })).toBeNull();
    expect(savedCardOf({ title: "瀏覽器排行", definition: ranking("page", "visitors"), view: "devices" })).toBeNull();
    expect(savedCardOf({ title: "渠道排行", definition: ranking("channel", "visitors", { last: "14d" }), view: "acquisition" })).toBeNull();
  });
});

describe("fullRows", () => {
  it("pairs half-width cards and widens one left alone", () => {
    expect(fullRows([true, true, false, true, true])).toEqual([false, false, true, false, false]);
    expect(fullRows([true, false, true])).toEqual([true, true, true]);
    expect(fullRows([true, true, true])).toEqual([false, false, true]);
  });
});
