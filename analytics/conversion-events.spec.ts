import { beforeAll, describe, expect, test } from "vitest";

import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import { Seed, siteHandle, writeFxRates } from "../test/analytics-seed.js";
import type { ClickHouseHttp } from "../clickhouse/index.js";
import type { GoalId } from "../tenancy/index.js";
import { squash } from "../workers/pipeline/squash.js";
import { analyticsClickHouse } from "./clickhouse.js";
import { readsConversionEvents } from "./compile/reports.js";
import { type AnalyticsDeps, runQuery } from "./engine.js";
import type { Matcher } from "./matcher.js";
import { type MetricValues, type QueryResult, type ReportDefinitionInput, reportDefinitionSchema } from "./model.js";
import { type GoalRecord, resolveQuery } from "./resolve.js";

/**
 * Conversion metrics from conversion_events equal conversion metrics from the events: each report runs
 * as is (conversion_events) and with one more goal on a page nobody visits (a pageview goal keeps the
 * events), and both must give the same literal answer, before and after the squash folds the pending merges.
 */
const SITE = 44;
const NOW = new Date("2026-10-31T04:00:00Z");
const OCTOBER = { from: "2026-10-01", to: "2026-10-31" } as const;
const KHH = { country: "TW", region: "TW-KHH", city: "Kaohsiung" };

const goal = (id: string, matcher: Matcher): [GoalId, GoalRecord] => [id as GoalId, { id: id as GoalId, name: id, matcher, deletedAt: null }];
const SIGNUP = "goal_signup44";
const PRO_SIGNUP = "goal_prosignup44";
const PRO_PURCHASE = "goal_propurchase44";
const NOWHERE = "goal_nowhere44";
const GOALS = new Map([
  goal(SIGNUP, { kind: "event", event: "signup", where: [] }),
  goal(PRO_SIGNUP, { kind: "event", event: "signup", where: [{ property: "plan", op: "is", values: ["pro"] }] }),
  goal(PRO_PURCHASE, { kind: "event", event: "purchase", where: [{ property: "plan", op: "contains", values: ["PRO"] }] }),
  goal(NOWHERE, { kind: "pageview", path: "/nowhere", where: [] }),
]);

let ch: TestClickHouse;
let pipeline: ClickHouseHttp;
let deps: AnalyticsDeps;

beforeAll(async () => {
  ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, [
    { day: "2026-01-01", currency: "USD", perUsd: 1 },
    { day: "2026-01-01", currency: "TWD", perUsd: 32 },
  ]);
  const early = new Seed(SITE);
  early.visit({
    who: "ann",
    at: "2026-10-03T10:00:00+08:00",
    channel: "Paid Search",
    referrer: "google.com",
    utm: { campaign: "autumn" },
    events: [{ path: "/" }, { path: "/pricing" }, { name: "signup", properties: { plan: "pro" } }],
  });
  // The order rides on a pageview.
  early.visit({ who: "ann", at: "2026-10-08T10:00:00+08:00", events: [{ path: "/" }, { path: "/thanks", revenue: { orderId: "O1", amount: 2000, currency: "TWD" } }] });
  early.visit({
    who: "bo",
    at: "2026-10-09T10:00:00+08:00",
    channel: "Email",
    geo: KHH,
    events: [{ path: "/" }, { name: "purchase", properties: { plan: "free" }, revenue: { orderId: "O2", amount: 10, currency: "USD" } }],
  });
  // The same order again: counted once, on its first row.
  early.visit({ who: "bo", at: "2026-10-11T10:00:00+08:00", events: [{ name: "purchase", properties: { plan: "free" }, revenue: { orderId: "O2", amount: 10, currency: "USD" } }] });
  early.visit({ who: "c-phone", at: "2026-10-12T10:00:00+08:00", channel: "Organic Social", referrer: "line.me", events: [{ path: "/" }, { name: "signup", properties: { plan: "free" } }] });
  early.visit({
    who: "c-laptop",
    at: "2026-10-14T10:00:00+08:00",
    events: [{ path: "/pricing" }, { name: "purchase", properties: { plan: "pro" }, revenue: { orderId: "O3", amount: 990, currency: "TWD" } }],
  });
  await early.write(pipeline);
  // A later batch merges the two devices, so the rows above keep their pre-merge persons until the squash.
  const late = new Seed(SITE);
  late.identify("c-phone", "cara", "2026-10-14T10:05:00+08:00");
  late.identify("c-laptop", "cara", "2026-10-14T10:06:00+08:00");
  late.serverEvent("cara", "2026-10-14T12:00:00+08:00", { name: "purchase", properties: { plan: "pro-annual" }, revenue: { orderId: "O4", amount: 500, currency: "TWD" } });
  await late.write(pipeline);
  const analytics = analyticsClickHouse(roleCredentials(ch, "tallyo_analytics"));
  // Uncached, or the answers after the squash would be the cached ones from before it.
  deps = {
    clickhouse: { run: (query, options) => analytics.run(query, { ...options, cacheSeconds: 0 }) },
    goals: async (_, ids) => ids.flatMap((id) => (GOALS.get(id) ? [GOALS.get(id)!] : [])),
    now: () => NOW,
  };
}, 60_000);

/** The report from conversion_events, after checking the events give the same answer. */
async function conversions(input: ReportDefinitionInput) {
  if (input.report.kind === "funnel") throw new Error("funnels read the events");
  const nowhere = { goal: NOWHERE, measure: "conversions" } as const;
  const definition = reportDefinitionSchema.parse(input);
  const fromEvents = reportDefinitionSchema.parse({ ...input, report: { ...input.report, metrics: [...input.report.metrics, nowhere] } });
  const site = siteHandle(SITE);
  expect(readsConversionEvents(resolveQuery(site, definition, GOALS, NOW))).toBe(true);
  expect(readsConversionEvents(resolveQuery(site, fromEvents, GOALS, NOW))).toBe(false);
  const [narrow, events] = await Promise.all([runQuery(deps, site, definition), runQuery(deps, site, fromEvents)]);
  expect(narrow).toEqual(withoutMetric(events, `goal:${NOWHERE}:conversions`));
  return narrow;
}

function withoutMetric(result: QueryResult, key: string): unknown {
  const drop = (values: MetricValues) => Object.fromEntries(Object.entries(values).filter(([name]) => name !== key));
  if (result.kind === "trend") {
    return { ...result, metrics: result.metrics.filter((name) => name !== key), totals: drop(result.totals), series: result.series.map((bucket) => ({ ...bucket, values: drop(bucket.values) })) };
  }
  if (result.kind === "ranking") {
    return { ...result, metrics: result.metrics.filter((name) => name !== key), rows: result.rows.map((row) => ({ ...row, values: drop(row.values) })) };
  }
  return result;
}

const DAILY: ReportDefinitionInput = {
  range: OCTOBER,
  report: { kind: "trend", interval: "day", metrics: ["visitors", "orders", "revenue", "paying_visitors", { goal: SIGNUP, measure: "conversions" }, { goal: PRO_PURCHASE, measure: "rate" }] },
};
const BY_CHANNEL: ReportDefinitionInput = {
  range: OCTOBER,
  report: { kind: "ranking", dimension: "channel", metrics: ["visitors", "orders", "revenue", { goal: PRO_PURCHASE, measure: "conversions" }], sort: "revenue" },
};
const BY_PLAN_ON_PRICING: ReportDefinitionInput = {
  range: OCTOBER,
  filters: [{ dimension: "page", op: "contains", values: ["pricing"] }],
  report: { kind: "ranking", dimension: { property: "plan" }, metrics: ["visitors", "revenue", { goal: PRO_SIGNUP, measure: "conversions" }], sort: "revenue" },
};
const FIRST_TOUCH_CAMPAIGN: ReportDefinitionInput = {
  range: OCTOBER,
  attribution: "first_touch",
  report: { kind: "ranking", dimension: "campaign", metrics: ["visitors", "revenue", { goal: SIGNUP, measure: "conversions" }] },
};
const SOCIAL_IN_TAIWAN: ReportDefinitionInput = {
  range: OCTOBER,
  filters: [{ dimension: "channel", op: "is", values: ["Organic Social"] }, { dimension: "country", op: "is", values: ["TW"] }],
  report: { kind: "trend", interval: "month", metrics: ["visitors", "orders", "revenue", { goal: PRO_PURCHASE, measure: "conversions" }] },
};

async function answers() {
  const daily = await conversions(DAILY);
  const channel = await conversions(BY_CHANNEL);
  const plan = await conversions(BY_PLAN_ON_PRICING);
  const campaign = await conversions(FIRST_TOUCH_CAMPAIGN);
  const social = await conversions(SOCIAL_IN_TAIWAN);
  return {
    totals: daily.kind === "trend" ? daily.totals : undefined,
    days: daily.kind === "trend" ? daily.series.filter((bucket) => bucket.values.visitors !== 0) : undefined,
    channel: channel.kind === "ranking" ? channel.rows : undefined,
    plan: plan.kind === "ranking" ? plan.rows : undefined,
    campaign: campaign.kind === "ranking" ? campaign.rows : undefined,
    social: social.kind === "trend" ? social.totals : undefined,
  };
}

const signups = `goal:${SIGNUP}:conversions`;
const proRate = `goal:${PRO_PURCHASE}:rate`;
const proPurchases = `goal:${PRO_PURCHASE}:conversions`;
const proSignups = `goal:${PRO_SIGNUP}:conversions`;

const EXPECTED = {
  totals: { visitors: 3, orders: 4, revenue: 3810, paying_visitors: 3, [signups]: 2, [proRate]: 1 / 3 },
  days: [
    { start: "2026-10-03", values: { visitors: 1, orders: 0, revenue: 0, paying_visitors: 0, [signups]: 1, [proRate]: 0 } },
    { start: "2026-10-08", values: { visitors: 1, orders: 1, revenue: 2000, paying_visitors: 1, [signups]: 0, [proRate]: 0 } },
    { start: "2026-10-09", values: { visitors: 1, orders: 1, revenue: 320, paying_visitors: 1, [signups]: 0, [proRate]: 0 } },
    { start: "2026-10-11", values: { visitors: 1, orders: 0, revenue: 0, paying_visitors: 0, [signups]: 0, [proRate]: 0 } },
    { start: "2026-10-12", values: { visitors: 1, orders: 0, revenue: 0, paying_visitors: 0, [signups]: 1, [proRate]: 0 } },
    { start: "2026-10-14", values: { visitors: 1, orders: 2, revenue: 1490, paying_visitors: 1, [signups]: 0, [proRate]: 1 } },
  ],
  channel: [
    { value: "Paid Search", values: { visitors: 1, orders: 1, revenue: 2000, [proPurchases]: 0 } },
    { value: "Organic Social", values: { visitors: 1, orders: 2, revenue: 1490, [proPurchases]: 1 } },
    { value: "Email", values: { visitors: 1, orders: 1, revenue: 320, [proPurchases]: 0 } },
    { value: "Direct", values: { visitors: 3, orders: 0, revenue: 0, [proPurchases]: 0 } },
  ],
  plan: [
    { value: "", values: { visitors: 0, revenue: 1490, [proSignups]: 1 } },
    { value: "pro", values: { visitors: 2, revenue: 0, [proSignups]: 0 } },
    { value: "pro-annual", values: { visitors: 1, revenue: 0, [proSignups]: 0 } },
  ],
  campaign: [
    { value: "", values: { visitors: 2, revenue: 1810, [signups]: 1 } },
    { value: "autumn", values: { visitors: 1, revenue: 2000, [signups]: 1 } },
  ],
  social: { visitors: 1, orders: 2, revenue: 1490, [proPurchases]: 1 },
};

describe("conversion metrics from conversion_events", () => {
  test("equal the events' with an order on a pageview, a repeated order, goals with property conditions and a pending merge", async () => {
    expect(await answers()).toEqual(EXPECTED);
  });

  test("the squash rewrites conversion_events like events, and the answers stay the same", async () => {
    await squash(pipeline, new Date(Date.now() + 60 * 60_000));
    const persons = (table: string) =>
      ch.owner.select<{ persons: string; cara: string }>(
        `SELECT uniqExact(person_id) AS persons, countIf(person_id = cityHash64('cara')) AS cara FROM ${table}
         WHERE site_id = ${SITE} AND distinct_id_hash IN (cityHash64('c-phone'), cityHash64('c-laptop')) AND event != '$pageview'`,
        new Map(),
      );
    expect(await persons("events_v2")).toEqual([{ persons: "1", cara: "2" }]);
    expect(await persons("conversion_events")).toEqual([{ persons: "1", cara: "2" }]);
    expect(await answers()).toEqual(EXPECTED);
  });
});
