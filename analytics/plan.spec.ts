import { describe, expect, test } from "vitest";

import { siteHandle } from "../test/analytics-seed.js";
import { type ReportDefinitionInput, reportDefinitionSchema } from "./model.js";
import { planVisits, splitRange } from "./plan.js";
import { resolveQuery } from "./resolve.js";

const TAIPEI = { gen: 3, timezone: "Asia/Taipei" };
const dates = (from: string, to: string) => ({ from, to, timezone: "Asia/Taipei" });
const kinds = (segments: ReturnType<typeof splitRange>) =>
  segments.map((segment) => (segment.kind === "local_month" ? `month ${segment.month}` : `${segment.kind} ${segment.from}..${segment.to}`));

describe("splitRange cuts a window into whole local months and at most two edge runs", () => {
  test("a long window", () => {
    const segments = splitRange(dates("2024-03-15", "2026-11-04"), TAIPEI, { months: true, days: "rollup", firstWholeDay: undefined });
    expect(kinds(segments).slice(0, 3)).toEqual(["local_days 2024-03-15..2024-03-31", "month 2024-04-01", "month 2024-05-01"]);
    expect(kinds(segments).slice(-2)).toEqual(["month 2026-10-01", "local_days 2026-11-01..2026-11-04"]);
    expect(segments).toHaveLength(33);
    expect(segments.every((segment) => segment.kind === "fine_days" || segment.calendar === TAIPEI)).toBe(true);
  });

  test("one whole month, and a window inside a month", () => {
    expect(kinds(splitRange(dates("2026-10-01", "2026-10-31"), TAIPEI, { months: true, days: "rollup", firstWholeDay: undefined }))).toEqual(["month 2026-10-01"]);
    expect(kinds(splitRange(dates("2026-10-03", "2026-10-20"), TAIPEI, { months: true, days: "rollup", firstWholeDay: undefined }))).toEqual(["local_days 2026-10-03..2026-10-20"]);
  });

  test("edges from a fine source are UTC instants of local midnights", () => {
    const [first] = splitRange(dates("2026-07-15", "2026-10-31"), TAIPEI, { months: true, days: "session_hours", firstWholeDay: undefined });
    expect(first).toEqual({ kind: "fine_days", from: "2026-07-15", to: "2026-07-31", source: "session_hours", start: new Date("2026-07-14T16:00:00Z"), end: new Date("2026-07-31T16:00:00Z") });
  });

  test("a day or week series reads day rows throughout", () => {
    expect(kinds(splitRange(dates("2026-07-15", "2026-10-31"), TAIPEI, { months: false, days: "rollup", firstWholeDay: undefined }))).toEqual(["local_days 2026-07-15..2026-10-31"]);
  });

  test("the month the retention cut passes through is read as days", () => {
    expect(kinds(splitRange(dates("2026-01-01", "2026-04-30"), TAIPEI, { months: true, days: "rollup", firstWholeDay: "2026-02-10" }))).toEqual([
      "local_days 2026-01-01..2026-02-28",
      "month 2026-03-01",
      "month 2026-04-01",
    ]);
  });

  test("a window in another timezone than the calendar is refused", () => {
    expect(() => splitRange({ ...dates("2026-07-01", "2026-10-31"), timezone: "Asia/Tokyo" }, TAIPEI, { months: true, days: "rollup", firstWholeDay: undefined })).toThrow(
      "splitRange: a window in Asia/Tokyo cannot read rollups bucketed in Asia/Taipei",
    );
  });
});

const NOW = new Date("2026-11-05T04:00:00Z");
const READY = siteHandle(1, "Asia/Taipei", "TWD", {
  history: { firstEventAt: new Date("2024-03-15T00:00:00Z"), retentionDays: 1125 },
  rollups: { ready: true, gen: 3, build: 77, timezone: "Asia/Taipei" },
});
const ALL_TIME = { preset: "all_time" } as const;
const VISITS = ["visitors", "sessions", "pageviews"] as const;

function plan(input: ReportDefinitionInput, site = READY) {
  const result = planVisits(resolveQuery(site, reportDefinitionSchema.parse(input), new Map(), NOW));
  return result.source === "rows" ? result.why : { slice: result.slice, pair: result.pair?.filter, geo: result.geoContainment !== undefined, decode: result.decode, segments: result.segments.length };
}

describe("planVisits answers from rollups exactly where the slices hold the answer", () => {
  test("an all-time overview reads the total slice: its months and two edge runs", () => {
    expect(plan({ range: ALL_TIME, report: { kind: "trend", interval: "month", metrics: [...VISITS] } })).toEqual({ slice: "total", pair: undefined, geo: false, decode: undefined, segments: 33 });
  });

  test("a session-level filter is a row predicate on its slice; a geo filter adds containment", () => {
    expect(plan({ range: ALL_TIME, filters: [{ dimension: "channel", op: "is", values: ["Email"] }], report: { kind: "trend", interval: "month", metrics: [...VISITS] } })).toMatchObject({ slice: "channel", geo: false });
    expect(plan({ range: ALL_TIME, filters: [{ dimension: "country", op: "is", values: ["TW"] }], report: { kind: "trend", interval: "month", metrics: [...VISITS] } })).toMatchObject({ slice: "country", geo: true });
  });

  test("a ranking filtered on a pair dimension reads pair rows, and refuses sessions", () => {
    expect(plan({ range: ALL_TIME, filters: [{ dimension: "channel", op: "is", values: ["Email"] }], report: { kind: "ranking", dimension: "campaign", metrics: ["visitors", "pageviews"] } })).toMatchObject({ slice: "campaign", pair: "channel" });
    expect(plan({ range: ALL_TIME, filters: [{ dimension: "channel", op: "is", values: ["Email"] }], report: { kind: "ranking", dimension: "campaign", metrics: [...VISITS] } })).toBe("pair_sessions");
    expect(plan({ range: ALL_TIME, filters: [{ dimension: "channel", op: "is", values: ["Email"] }], report: { kind: "ranking", dimension: "campaign", metrics: ["visitors", "bounce_rate"] } })).toBe("pair_sessions");
    expect(plan({ range: ALL_TIME, filters: [{ dimension: "channel", op: "is", values: ["Email"] }], report: { kind: "ranking", dimension: "city", metrics: ["visitors", "pageviews"] } })).toBe("two_dimensions");
  });

  test("a wide ranking by pageviews decodes visitors for the shown rows only", () => {
    expect(plan({ range: ALL_TIME, report: { kind: "ranking", dimension: "page", metrics: ["pageviews", "visitors"], sort: "pageviews" } })).toMatchObject({ decode: "shown_rows" });
    expect(plan({ range: ALL_TIME, report: { kind: "ranking", dimension: "page", metrics: ["pageviews", "visitors"], sort: "visitors" } })).toMatchObject({ decode: "all_values" });
  });

  test("a report counting events reads its edge days from the events, which session_hours cannot count", () => {
    const edges = (metrics: readonly ("visitors" | "events")[]) => {
      const planned = planVisits(resolveQuery(READY, reportDefinitionSchema.parse({ range: ALL_TIME, report: { kind: "ranking", dimension: "campaign", metrics: [...metrics] } }), new Map(), NOW));
      return planned.source === "rollups" ? planned.segments.flatMap((segment) => (segment.kind === "fine_days" ? [segment.source] : [])) : planned.why;
    };
    expect(edges(["visitors"])).toEqual(["session_hours", "session_hours"]);
    expect(edges(["visitors", "events"])).toEqual(["events", "events"]);
  });

  test("a wide ranking by events decodes the shown rows too; one by revenue decodes every value", () => {
    expect(plan({ range: ALL_TIME, report: { kind: "ranking", dimension: "page", metrics: ["events", "visitors"], sort: "events" } })).toMatchObject({ decode: "shown_rows" });
    expect(plan({ range: ALL_TIME, report: { kind: "ranking", dimension: "page", metrics: ["revenue", "visitors"], sort: "revenue" } })).toMatchObject({ decode: "all_values" });
  });

  test.each([
    ["no_rollup_slice", { range: ALL_TIME, report: { kind: "ranking", dimension: "source", metrics: [...VISITS] } }, READY],
    ["no_rollup_slice", { range: ALL_TIME, filters: [{ dimension: "source", op: "is", values: ["Direct"] }], report: { kind: "trend", interval: "day", metrics: [...VISITS] } }, READY],
    ["not_ready", { range: ALL_TIME, report: { kind: "trend", interval: "month", metrics: [...VISITS] } }, siteHandle(1)],
    ["recent", { range: { last: "90d" }, report: { kind: "trend", interval: "month", metrics: [...VISITS] } }, READY],
    ["event_level_filter", { range: ALL_TIME, filters: [{ dimension: "page", op: "is", values: ["/"] }], report: { kind: "trend", interval: "month", metrics: [...VISITS] } }, READY],
    ["property", { range: ALL_TIME, filters: [{ dimension: { property: "plan" }, op: "is", values: ["pro"] }], report: { kind: "trend", interval: "month", metrics: [...VISITS] } }, READY],
    ["two_dimensions", { range: ALL_TIME, filters: [{ dimension: "channel", op: "is", values: ["Email"] }, { dimension: "country", op: "is", values: ["TW"] }], report: { kind: "trend", interval: "month", metrics: [...VISITS] } }, READY],
    ["two_dimensions", { range: ALL_TIME, filters: [{ dimension: "campaign", op: "is", values: ["brand"] }], report: { kind: "ranking", dimension: "city", metrics: ["visitors"] } }, READY],
    ["first_touch_grouping", { range: ALL_TIME, attribution: "first_touch", report: { kind: "ranking", dimension: "channel", metrics: ["visitors"] } }, READY],
    ["daily_series", { range: ALL_TIME, filters: [{ dimension: "campaign", op: "is", values: ["brand"] }], report: { kind: "trend", interval: "day", metrics: [...VISITS] } }, READY],
    ["other_timezone", { range: ALL_TIME, report: { kind: "trend", interval: "month", metrics: [...VISITS] } }, siteHandle(1, "Asia/Tokyo", "TWD", { history: READY.history, rollups: READY.rollups })],
  ] as const)("%s reads rows", (why, input, site) => {
    expect(plan(input as unknown as ReportDefinitionInput, site)).toBe(why);
  });
});
