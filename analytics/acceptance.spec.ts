import { beforeAll, describe, expect, test } from "vitest";

import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import { referenceData, Seed, siteHandle, writeFxRates, type FxRate } from "../test/analytics-seed.js";
import type { GoalId } from "../tenancy/index.js";
import { DIMENSIONS, type DimensionName } from "./catalog.js";
import { analyticsClickHouse } from "./clickhouse.js";
import { type AnalyticsDeps, runQuery } from "./engine.js";
import { type QueryResult, type ReportDefinitionInput, reportDefinitionSchema } from "./model.js";
import { evaluateReference, type ReferenceData } from "./reference.js";
import type { LinkCatalog } from "./links.js";
import type { GoalRecord } from "./resolve.js";

/**
 * The analytics oracles. Edge-shaped events go through the pipeline's consumer into a real
 * ClickHouse (the migrations in clickhouse/), `runQuery` answers as the tallyo_analytics user, and
 * the reference implementation answers from the stored rows; they must agree, and the headline
 * numbers are also pinned literally.
 */
const SITE = 41;
const NOW = new Date("2026-10-31T04:00:00Z");
const OCTOBER = { from: "2026-10-01", to: "2026-10-31" } as const;

const SIGNUP = "goal_signup01" as GoalId;
const PRICING = "goal_pricing01" as GoalId;
const PRO = "goal_pro00001" as GoalId;
const GONE = "goal_gone00001" as GoalId;
const GOALS = new Map<GoalId, GoalRecord>([
  [SIGNUP, { id: SIGNUP, name: "Signup", matcher: { kind: "event", event: "signup", where: [] }, deletedAt: null }],
  [PRICING, { id: PRICING, name: "Pricing", matcher: { kind: "pageview", path: "/pricing*", where: [] }, deletedAt: null }],
  [PRO, { id: PRO, name: "Pro purchase", matcher: { kind: "event", event: "purchase", where: [{ property: "plan", op: "is", values: ["pro"] }] }, deletedAt: null }],
  [GONE, { id: GONE, name: "Old goal", matcher: { kind: "event", event: "old", where: [] }, deletedAt: new Date("2026-10-20T00:00:00Z") }],
]);

const FX: FxRate[] = [
  { day: "2026-06-01", currency: "USD", perUsd: 1 },
  { day: "2026-06-01", currency: "TWD", perUsd: 32 },
  { day: "2026-10-15", currency: "TWD", perUsd: 30 },
  { day: "2026-06-01", currency: "JPY", perUsd: 150 },
];

const LINKS: LinkCatalog = {
  links: [
    { id: "lnk_ad000001", name: "Mia 雙 11 開箱", tags: ["Mia", "網紅", "雙 11"] },
    { id: "lnk_line0001", name: "LINE 推播", tags: ["LINE 官方帳號", "雙 11"] },
    { id: "lnk_fb000001", name: "Mia 秋季貼文", tags: ["Mia", "網紅"] },
    { id: "lnk_edm00001", name: "十月電子報", tags: [] },
    { id: "lnk_bio00001", name: "Mia 個人簡介", tags: ["Mia", "常駐"] },
  ],
};

const EMAIL_BOB = `em_${"b".repeat(64)}`;
const KHH = { country: "TW", region: "TW-KHH", city: "Kaohsiung" };

function seedSite(seed: Seed): void {
  // A5: anonymous on a phone from a Google ad, logs in, later buys on a laptop.
  seed.visit({ who: "a-phone", at: "2026-10-03T10:00:00+08:00", channel: "Paid Search", referrer: "google.com.tw", utm: { source: "google", medium: "cpc", campaign: "brand" }, link: "lnk_ad000001", landing: "/pricing", events: [{ path: "/pricing" }, { path: "/pricing/pro", after: 2 }] });
  seed.identify("a-phone", "alice", "2026-10-03T10:05:00+08:00");
  seed.visit({ who: "a-laptop", at: "2026-10-10T20:00:00+08:00", events: [{ path: "/" }, { name: "signup", after: 1 }] });
  seed.identify("a-laptop", "alice", "2026-10-10T20:02:00+08:00");
  seed.visit({ who: "alice", anon: "a-laptop", at: "2026-10-10T20:03:00+08:00", events: [{ path: "/checkout" }, { name: "purchase", after: 2, properties: { plan: "pro" }, revenue: { orderId: "O1", amount: 1990, currency: "TWD" } }] });

  // A23: the same email on a phone and a laptop, never identified; mixed currencies.
  seed.visit({ who: "b-phone", at: "2026-10-05T12:00:00+08:00", channel: "Organic Social", referrer: "line.me", link: "lnk_line0001", events: [{ path: "/blog/post" }, { name: "purchase", after: 3, emailKey: EMAIL_BOB, properties: { plan: "basic" }, revenue: { orderId: "O2", amount: 100, currency: "USD" } }] });
  seed.visit({ who: "b-laptop", at: "2026-10-20T09:00:00+08:00", events: [{ path: "/" }, { name: "purchase", after: 4, emailKey: EMAIL_BOB, properties: { plan: "pro" }, revenue: { orderId: "O3", amount: 5000, currency: "JPY" } }] });

  // A16 and a duplicate order_id: the script and the server both report O4; a server-only O5.
  seed.visit({ who: "c-1", at: "2026-10-12T15:00:00+08:00", channel: "Paid Social", referrer: "facebook.com", utm: { source: "facebook", medium: "paid_social", campaign: "autumn" }, link: "lnk_fb000001", landing: "/landing/autumn", events: [{ path: "/landing/autumn" }, { name: "purchase", after: 60, properties: { plan: "pro" }, revenue: { orderId: "O4", amount: 2990, currency: "TWD" } }] });
  seed.identify("c-1", "carol", "2026-10-12T15:01:00+08:00");
  seed.serverEvent("carol", "2026-10-12T17:00:00+08:00", { name: "purchase", properties: { plan: "pro" }, revenue: { orderId: "O4", amount: 2990, currency: "TWD" } });
  seed.serverEvent("carol", "2026-10-12T18:00:00+08:00", { name: "purchase", properties: { plan: "addon" }, revenue: { orderId: "O5", amount: 500, currency: "TWD" } });

  // D49: a touch exactly 90 days before the conversion credits it; 90 days and 1 ms does not.
  seed.visit({ who: "dave", at: "2026-07-12T10:00:00.000+08:00", channel: "Paid Search", referrer: "google.com", landing: "/ads" });
  seed.visit({ who: "dave", at: "2026-10-10T10:00:00.000+08:00", events: [{ name: "signup", after: 0 }] });
  seed.visit({ who: "erin", at: "2026-07-13T10:00:00.000+08:00", channel: "Email", utm: { source: "newsletter", medium: "email" }, landing: "/news" });
  seed.visit({ who: "erin", at: "2026-10-11T10:00:00.001+08:00", events: [{ name: "signup", after: 0 }] });
  // ...at the range start too: a conversion at the first instant of October, a touch 90 days before.
  seed.visit({ who: "frank", at: "2026-07-03T00:00:00.000+08:00", channel: "Referral", referrer: "blog.example.org", landing: "/refer" });
  seed.visit({ who: "frank", at: "2026-10-01T00:00:00.000+08:00", events: [{ name: "signup", after: 0 }] });

  // A8 geo: a session that starts in Taipei and buys from Kaohsiung.
  seed.visit({ who: "gina", at: "2026-10-18T11:00:00+08:00", channel: "Organic Search", referrer: "google.com.tw", keyword: "保濕", landing: "/serum", events: [{ path: "/serum" }, { name: "purchase", after: 10, geo: KHH, properties: { plan: "basic" }, revenue: { orderId: "O6", amount: 800, currency: "TWD" } }] });

  // A8 cross-device: a later non-Direct touch on another merged device wins.
  seed.visit({ who: "h-1", at: "2026-10-02T09:00:00+08:00", channel: "Paid Search", referrer: "google.com", utm: { source: "google", medium: "cpc", campaign: "generic" }, landing: "/pricing" });
  seed.identify("h-1", "hank", "2026-10-02T09:02:00+08:00");
  seed.visit({ who: "h-2", at: "2026-10-08T21:00:00+08:00", channel: "Email", utm: { source: "newsletter", medium: "email", campaign: "oct" }, link: "lnk_edm00001", landing: "/news/oct" });
  seed.identify("h-2", "hank", "2026-10-08T21:01:00+08:00");
  seed.visit({ who: "hank", anon: "h-1", at: "2026-10-09T08:00:00+08:00", events: [{ path: "/pricing" }, { name: "purchase", after: 1, properties: { plan: "pro" }, revenue: { orderId: "O7", amount: 1000, currency: "TWD" } }] });

  // Plain traffic, properties, a server-only signup with no browser session (D42).
  seed.visit({ who: "ivy", at: "2026-10-14T13:00:00+08:00", channel: "Organic Search", referrer: "bing.com", keyword: "serum", landing: "/blog/serum", events: [{ path: "/blog/serum" }, { path: "/pricing", after: 5 }, { name: "click_cta", after: 6, properties: { button: "hero", n: 2 } }] });
  seed.visit({ who: "jack", at: "2026-10-30T23:50:00+08:00", events: [{ path: "/blog/post" }, { path: "/blog/other", after: 15 }] });
  seed.serverEvent("kim", "2026-10-16T10:00:00+08:00", { name: "signup", properties: { plan: "basic" } });
}

let ch: TestClickHouse;
let deps: AnalyticsDeps;
let data: ReferenceData;
const site = siteHandle(SITE);

beforeAll(async () => {
  ch = await testClickHouse();
  const pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, FX);
  const seed = new Seed(SITE);
  seedSite(seed);
  await seed.write(pipeline);
  deps = {
    clickhouse: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")),
    goals: async (_, ids) => ids.flatMap((id) => (GOALS.get(id) ? [GOALS.get(id)!] : [])),
    links: async () => LINKS,
    now: () => NOW,
  };
  data = { ...(await referenceData(ch.owner, { chId: SITE, timezone: "Asia/Taipei", currency: "TWD" }, GOALS, FX)), links: LINKS };
}, 60_000);

function comparable(result: QueryResult) {
  const round = (value: unknown): unknown =>
    typeof value === "number" ? Math.round(value * 1e6) / 1e6 : Array.isArray(value) ? value.map(round) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, round(v)])) : value;
  const { meta, ...rest } = result as QueryResult & { meta: Record<string, unknown> };
  return round({ ...rest, direct: (meta as { direct?: unknown }).direct ?? null });
}

function roundAll(values: Readonly<Record<string, number | null | undefined>>) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, typeof value === "number" ? Math.round(value * 1e6) / 1e6 : value]));
}

async function both(input: ReportDefinitionInput, handle = site, reference = data) {
  const definition = reportDefinitionSchema.parse(input);
  const actual = await runQuery(deps, handle, definition);
  const expected = evaluateReference({ ...reference, site: { timezone: handle.timezone, currency: handle.currency } }, definition, NOW);
  return { actual, expected };
}

const ALL_METRICS = [
  "visitors",
  "sessions",
  "pageviews",
  "events",
  "bounce_rate",
  { goal: SIGNUP, measure: "conversions" },
  { goal: SIGNUP, measure: "rate" },
  { goal: PRICING, measure: "conversions" },
  { goal: PRO, measure: "rate" },
  "orders",
  "revenue",
  "paying_visitors",
  "revenue_rate",
  "revenue_per_visitor",
] as const;

describe("A7 overview metrics", () => {
  test("October totals and the daily series match the reference, with headline numbers pinned", async () => {
    const { actual, expected } = await both({ range: OCTOBER, report: { kind: "trend", interval: "day", metrics: [...ALL_METRICS] } });
    expect(comparable(actual)).toEqual(comparable(expected));
    if (actual.kind !== "trend") throw new Error("trend expected");
    // alice, bob (one person by email), carol, dave, erin, frank, gina, hank, ivy, jack, kim
    expect(actual.totals.visitors).toBe(11);
    // O1 1990 + O2 100 USD at 32 + O3 5000 JPY at 30/150 + O4 once + O5 + O6 800 + O7 1000
    expect(actual.totals.orders).toBe(7);
    expect(actual.totals.revenue).toBe(1990 + 3200 + 1000 + 2990 + 500 + 800 + 1000);
    expect(actual.totals.paying_visitors).toBe(5);
    expect(actual.totals[`goal:${SIGNUP}:conversions`]).toBe(5);
    expect(actual.series).toHaveLength(31);
    expect(actual.series[0]!.start).toBe("2026-10-01");
  });

  test("weekly and monthly buckets cut in the site's timezone", async () => {
    for (const interval of ["week", "month"] as const) {
      const { actual, expected } = await both({ range: OCTOBER, report: { kind: "trend", interval, metrics: [...ALL_METRICS] } });
      expect(comparable(actual)).toEqual(comparable(expected));
    }
  });

  test("a period with zero visitors gives null rates, never NaN", async () => {
    const { actual, expected } = await both({ range: { from: "2026-09-01", to: "2026-09-02" }, report: { kind: "trend", interval: "day", metrics: [...ALL_METRICS] } });
    expect(comparable(actual)).toEqual(comparable(expected));
    if (actual.kind !== "trend") throw new Error("trend expected");
    expect(actual.totals).toMatchObject({ visitors: 0, revenue: 0, revenue_rate: null, revenue_per_visitor: null, [`goal:${SIGNUP}:rate`]: null });
  });

  test("A11 a metric of a deleted goal is null and listed under issues; the rest runs", async () => {
    const { actual } = await both({ range: OCTOBER, report: { kind: "trend", interval: "month", metrics: ["visitors", { goal: GONE, measure: "rate" }] } });
    expect(actual.issues).toEqual([{ kind: "goal_deleted", goalId: GONE, goalName: "Old goal" }]);
    if (actual.kind !== "trend") throw new Error("trend expected");
    expect(actual.totals).toEqual({ visitors: 11, [`goal:${GONE}:rate`]: null });
  });
});

describe("A21 currency", () => {
  test("changing the site's reporting currency re-expresses all past revenue at each event day's rate", async () => {
    const usd = siteHandle(SITE, "Asia/Taipei", "USD");
    const { actual, expected } = await both({ range: OCTOBER, report: { kind: "trend", interval: "month", metrics: ["revenue", "orders"] } }, usd);
    expect(comparable(actual)).toEqual(comparable(expected));
    if (actual.kind !== "trend") throw new Error("trend expected");
    // O1 1990/32, O2 100, O3 5000/150, O4 2990/32, O5 500/32, O6 800/30, O7 1000/32
    expect(actual.totals.revenue).toBe(Math.round((1990 / 32 + 100 + 5000 / 150 + 2990 / 32 + 500 / 32 + 800 / 30 + 1000 / 32) * 100) / 100);
  });
});

const RANKING_METRICS = ["visitors", "sessions", "pageviews", "events", "bounce_rate", { goal: SIGNUP, measure: "conversions" }, { goal: PRO, measure: "rate" }, "orders", "revenue", "paying_visitors", "revenue_rate", "revenue_per_visitor"] as const;

describe("A8 rankings", () => {
  const models = ["last_non_direct", "first_touch", "converting_session"] as const;
  for (const dimension of Object.keys(DIMENSIONS) as DimensionName[]) {
    for (const attribution of models) {
      if (attribution === "first_touch" && !("firstTouch" in DIMENSIONS[dimension])) continue;
      test(`${dimension} under ${attribution}`, async () => {
        const { actual, expected } = await both({ range: OCTOBER, attribution, report: { kind: "ranking", dimension, metrics: [...RANKING_METRICS], sort: "revenue" } });
        expect(comparable(actual)).toEqual(comparable(expected));
      });
    }
  }

  test("a custom property dimension, sorted ascending by visitors with a limit", async () => {
    const { actual, expected } = await both({ range: OCTOBER, report: { kind: "ranking", dimension: { property: "plan" }, metrics: ["visitors", "orders", "revenue"], sort: "visitors", order: "asc", limit: 2 } });
    expect(comparable(actual)).toEqual(comparable(expected));
  });

  test("channel revenue under each model, pinned (D49, A5, A16, A23)", async () => {
    const revenueBy = async (attribution: (typeof models)[number]) => {
      const { actual } = await both({ range: OCTOBER, attribution, report: { kind: "ranking", dimension: "channel", metrics: ["revenue"] } });
      if (actual.kind !== "ranking") throw new Error("ranking expected");
      return Object.fromEntries(actual.rows.filter((row) => row.values.revenue).map((row) => [row.value, row.values.revenue]));
    };
    // last non-direct: alice's laptop purchase credits her phone's Google ad; bob's laptop his LINE visit;
    // carol's server payments her Facebook visit; hank's purchase his later Email visit on another device.
    expect(await revenueBy("last_non_direct")).toEqual({ "Paid Search": 1990, "Organic Social": 4200, "Paid Social": 3490, "Organic Search": 800, Email: 1000 });
    expect(await revenueBy("converting_session")).toEqual({ Direct: 1990 + 1000 + 1000, "Organic Social": 3200, "Paid Social": 3490, "Organic Search": 800 });
    expect(await revenueBy("first_touch")).toEqual({ "Paid Search": 1990 + 1000, "Organic Social": 4200, "Paid Social": 3490, "Organic Search": 800 });
  });

  test("source joins the entry's referrer domain and channel, credited like channel", async () => {
    const revenueBy = async (attribution: (typeof models)[number]) => {
      const { actual } = await both({ range: OCTOBER, attribution, report: { kind: "ranking", dimension: "source", metrics: ["revenue"] } });
      if (actual.kind !== "ranking") throw new Error("ranking expected");
      return Object.fromEntries(actual.rows.filter((row) => row.values.revenue).map((row) => [row.value, row.values.revenue]));
    };
    // The channel revenue above, with each entry's referrer domain; Email arrived without one.
    expect(await revenueBy("last_non_direct")).toEqual({
      "google.com.tw · Paid Search": 1990,
      "line.me · Organic Social": 4200,
      "facebook.com · Paid Social": 3490,
      "google.com.tw · Organic Search": 800,
      Email: 1000,
    });
    // hank's first touch was a Google ad without the .tw domain alice's had.
    expect(await revenueBy("first_touch")).toEqual({
      "google.com.tw · Paid Search": 1990,
      "google.com · Paid Search": 1000,
      "line.me · Organic Social": 4200,
      "facebook.com · Paid Social": 3490,
      "google.com.tw · Organic Search": 800,
    });
  });

  test("links and tags credit the visit's short link, a tag ranking counting a link under each of its tags", async () => {
    const revenueBy = async (dimension: "link" | "link_tag") => {
      const { actual } = await both({ range: OCTOBER, report: { kind: "ranking", dimension, metrics: ["revenue", "visitors"] } });
      if (actual.kind !== "ranking") throw new Error("ranking expected");
      return Object.fromEntries(actual.rows.filter((row) => row.values.revenue).map((row) => [row.value, row.values.revenue]));
    };
    // alice's ad link (Mia, 網紅, 雙 11) 1990, bob's LINE link (LINE 官方帳號, 雙 11) 4200, carol's Facebook link (Mia, 網紅) 3490;
    // gina came without a link (800) and hank's last touch is the untagged newsletter link (1000).
    expect(await revenueBy("link")).toEqual({ lnk_ad000001: 1990, lnk_line0001: 4200, lnk_fb000001: 3490, lnk_edm00001: 1000, "": 800 });
    expect(await revenueBy("link_tag")).toEqual({ Mia: 5480, "LINE 官方帳號": 4200, "網紅": 5480, "雙 11": 6190, "": 1800 });
  });

  test("a funnel filtered to visits from tagged links and broken down by link matches the reference", async () => {
    for (const attribution of models) {
      const { actual, expected } = await both({
        range: OCTOBER,
        attribution,
        filters: [{ dimension: "link_tag", op: "is_not", values: [""] }],
        report: { kind: "funnel", steps: [{ match: { kind: "pageview", path: "/*", where: [] } }, { match: { kind: "event", event: "purchase", where: [] } }], breakdown: "link" },
      });
      expect(comparable(actual)).toEqual(comparable(expected));
    }
  });

  test("events count every event, not persons", async () => {
    const { actual, expected } = await both({ range: OCTOBER, report: { kind: "ranking", dimension: "event", metrics: ["events", "visitors"] } });
    expect(comparable(actual)).toEqual(comparable(expected));
    if (actual.kind !== "ranking") throw new Error("ranking expected");
    const byEvent = Object.fromEntries(actual.rows.map((row) => [row.value, row.values]));
    // Purchases: alice, bob twice, carol three times (O4 from the script and the server, O5), gina, hank.
    expect(byEvent.purchase).toEqual({ events: 8, visitors: 5 });
    expect(byEvent.signup).toEqual({ events: 5, visitors: 5 });
  });

  test("the 90-day lookback is measured per conversion, at both ends of the range, with the Direct share line", async () => {
    const { actual, expected } = await both({ range: OCTOBER, report: { kind: "ranking", dimension: "channel", metrics: [{ goal: SIGNUP, measure: "conversions" }], sort: { goal: SIGNUP, measure: "conversions" } } });
    expect(comparable(actual)).toEqual(comparable(expected));
    if (actual.kind !== "ranking") throw new Error("ranking expected");
    const signups = Object.fromEntries(actual.rows.map((row) => [row.value, row.values[`goal:${SIGNUP}:conversions`]]));
    // dave: exactly 90 d -> Paid Search; erin: 90 d + 1 ms -> Direct; frank on Oct 1 00:00 -> Referral;
    // alice: her phone's ad (7 days before); kim: server-only, Unassigned.
    expect(signups).toMatchObject({ "Paid Search": 2, Direct: 1, Referral: 1, Unassigned: 1 });
    // Five signups: erin's had only Direct visits; dave's, frank's and alice's were Direct visits credited earlier.
    expect(actual.meta.direct).toEqual({ onlyDirect: 1 / 5, fromEarlierSource: 3 / 5 });
  });

  test("geo credits the entry row under last non-direct and first touch, the conversion row under converting session", async () => {
    const cityRevenue = async (attribution: (typeof models)[number]) => {
      const { actual } = await both({ range: { from: "2026-10-18", to: "2026-10-18" }, attribution, report: { kind: "ranking", dimension: "city", metrics: ["revenue"] } });
      if (actual.kind !== "ranking") throw new Error("ranking expected");
      return Object.fromEntries(actual.rows.map((row) => [row.value, row.values.revenue]));
    };
    expect(await cityRevenue("converting_session")).toEqual({ Kaohsiung: 800 });
    expect(await cityRevenue("last_non_direct")).toEqual({ Taipei: 800 });
    expect(await cityRevenue("first_touch")).toEqual({ Taipei: 800 });
  });

  test("a ranking by a count leaves out the values it counts none of, while a rate of 0 still ranks", async () => {
    const channels = async (sort: "visitors" | "revenue" | "bounce_rate") => {
      const { actual } = await both({ range: OCTOBER, report: { kind: "ranking", dimension: "channel", metrics: ["visitors", "revenue", "bounce_rate"], sort } });
      if (actual.kind !== "ranking") throw new Error("ranking expected");
      return actual.rows;
    };
    const byVisitors = await channels("visitors");
    const byRevenue = await channels("revenue");
    expect(byRevenue.length).toBeGreaterThan(0);
    expect(byRevenue.length).toBeLessThan(byVisitors.length);
    expect(byRevenue.every((row) => (row.values.revenue ?? 0) > 0)).toBe(true);
    expect((await channels("bounce_rate")).map((row) => row.value).sort()).toEqual(byVisitors.map((row) => row.value).sort());
  });
});

describe("A5, A16, A23 identity", () => {
  test("anonymous -> login -> second device is one visitor whose pre-login source is credited", async () => {
    const { actual } = await both({ range: OCTOBER, filters: [{ dimension: "channel", op: "is", values: ["Paid Search"] }], attribution: "first_touch", report: { kind: "trend", interval: "month", metrics: ["visitors", "revenue"] } });
    if (actual.kind !== "trend") throw new Error("trend expected");
    // alice (phone ad, laptop purchase), hank (first device ad) and dave (July ad, October signup):
    // three persons; the orders are alice's O1 and hank's O7.
    expect(actual.totals).toEqual({ visitors: 3, revenue: 2990 });
  });

  test("the same email on two devices without identify is one visitor", async () => {
    const { actual } = await both({ range: OCTOBER, filters: [{ dimension: "channel", op: "is", values: ["Organic Social"] }], attribution: "first_touch", report: { kind: "trend", interval: "month", metrics: ["visitors", "sessions", "paying_visitors", "orders"] } });
    if (actual.kind !== "trend") throw new Error("trend expected");
    expect(actual.totals).toEqual({ visitors: 1, sessions: 2, paying_visitors: 1, orders: 2 });
  });

  test("a server-API payment with the browser's distinct id is credited to that visitor's channel", async () => {
    const { actual } = await both({ range: OCTOBER, attribution: "converting_session", filters: [{ dimension: "channel", op: "is", values: ["Paid Social"] }], report: { kind: "trend", interval: "month", metrics: ["orders", "revenue"] } });
    if (actual.kind !== "trend") throw new Error("trend expected");
    expect(actual.totals).toEqual({ orders: 2, revenue: 3490 });
  });
});

describe("A10 filters read conversions through the attribution model", () => {
  const filterSets: NonNullable<ReportDefinitionInput["filters"]>[] = [
    [{ dimension: "channel", op: "is", values: ["Paid Search"] }],
    [{ dimension: "channel", op: "is_not", values: ["Direct"] }],
    [{ dimension: "country", op: "is", values: ["TW"] }, { dimension: "city", op: "contains", values: ["kao"] }],
    [{ dimension: "page", op: "regex", values: ["^/pricing"] }],
    [{ dimension: "event", op: "is", values: ["purchase"] }, { dimension: "channel", op: "is", values: ["Organic Social", "Email"] }],
    [{ dimension: { property: "plan" }, op: "is", values: ["pro"] }],
    [{ dimension: "landing_page", op: "contains", values: ["/pricing"] }, { dimension: "landing_page", op: "is", values: ["/news/oct"] }],
    [{ dimension: "source", op: "is", values: ["google.com.tw · Paid Search", "Email"] }],
    [{ dimension: "source", op: "contains", values: ["· organic"] }, { dimension: "country", op: "is", values: ["TW"] }],
    [{ dimension: "link_tag", op: "is", values: ["Mia"] }],
    [{ dimension: "link", op: "is_not", values: [""] }],
    [{ dimension: "link_tag", op: "is", values: ["雙 11"] }, { dimension: "link", op: "contains", values: ["mi"] }],
    [{ dimension: "link_tag", op: "is_not", values: ["雙 11"] }, { dimension: "channel", op: "is_not", values: ["Direct"] }],
    [{ dimension: "link", op: "contains", values: ["開箱", "電子報"] }],
    [{ dimension: "link", op: "is", values: ["lnk_line0001", ""] }],
    [{ dimension: "link_tag", op: "regex", values: ["^常"] }],
  ];
  for (const [index, filters] of filterSets.entries()) {
    for (const attribution of ["last_non_direct", "first_touch", "converting_session"] as const) {
      test(`filter set ${index} under ${attribution}: trend and channel ranking match the reference`, async () => {
        const trend = await both({ range: OCTOBER, filters, attribution, report: { kind: "trend", interval: "week", metrics: [...ALL_METRICS] } });
        expect(comparable(trend.actual)).toEqual(comparable(trend.expected));
        const ranking = await both({ range: OCTOBER, filters, attribution, report: { kind: "ranking", dimension: "channel", metrics: [...RANKING_METRICS], sort: "visitors" } });
        expect(comparable(ranking.actual)).toEqual(comparable(ranking.expected));
      });
    }
  }

  test("a filtered view equals the matching ranking row under the same model", async () => {
    for (const dimension of ["channel", "source", "link", "link_tag"] as const) {
      for (const attribution of ["last_non_direct", "first_touch", "converting_session"] as const) {
        const ranking = await both({ range: OCTOBER, attribution, report: { kind: "ranking", dimension, metrics: [...RANKING_METRICS] } });
        if (ranking.actual.kind !== "ranking") throw new Error("ranking expected");
        for (const row of ranking.actual.rows) {
          const view = await both({ range: OCTOBER, attribution, filters: [{ dimension, op: "is", values: [row.value] }], report: { kind: "trend", interval: "month", metrics: [...RANKING_METRICS] } });
          if (view.actual.kind !== "trend") throw new Error("trend expected");
          expect({ [dimension]: row.value, attribution, ...roundAll(view.actual.totals) }).toEqual({ [dimension]: row.value, attribution, ...roundAll(row.values) });
        }
      }
    }
  });
});

describe("budgets", () => {
  test.todo("A3 30-day query with filters and a breakdown on a 10M-events/month site: p95 under 2 s from Taiwan (phase 4, on the real box)");
});
