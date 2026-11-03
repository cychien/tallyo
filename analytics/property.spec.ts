import { beforeAll, describe, expect, test } from "vitest";

import type { Channel, Currency } from "../ingest/index.js";
import { createRoleUser, roleCredentials, testClickHouse } from "../test/clickhouse.js";
import { type FxRate, referenceData, Seed, siteHandle, type VisitEvent, writeFxRates } from "../test/analytics-seed.js";
import type { GoalId } from "../tenancy/index.js";
import { ATTRIBUTION_MODELS, DIMENSIONS, type DimensionName, OPERATORS } from "./catalog.js";
import { analyticsClickHouse } from "./clickhouse.js";
import { type AnalyticsDeps, runQuery } from "./engine.js";
import { type QueryResult, type ReportDefinitionInput, reportDefinitionSchema } from "./model.js";
import { evaluateReference, type ReferenceData } from "./reference.js";
import type { GoalRecord } from "./resolve.js";

/**
 * A10 as a property: random visitors, devices, identities, emails, server payments and orders,
 * then random reports with random filter sets under every model; the compiled SQL must equal the
 * reference every time. The generator is seeded, so a failure names a reproducible case.
 */
const SITE = 42;
const NOW = new Date("2026-10-31T04:00:00Z");

function prng(seed: number) {
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return state / 2 ** 31;
  };
  return {
    next,
    int: (max: number) => Math.floor(next() * max),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
    chance: (p: number) => next() < p,
  };
}

const CHANNELS: readonly { channel: Channel; referrer: string; source: string; medium: string }[] = [
  { channel: "Direct", referrer: "", source: "", medium: "" },
  { channel: "Direct", referrer: "", source: "", medium: "" },
  { channel: "Paid Search", referrer: "google.com", source: "google", medium: "cpc" },
  { channel: "Organic Search", referrer: "google.com.tw", source: "", medium: "" },
  { channel: "Organic Social", referrer: "line.me", source: "", medium: "" },
  { channel: "Paid Social", referrer: "facebook.com", source: "facebook", medium: "paid_social" },
  { channel: "Email", referrer: "", source: "newsletter", medium: "email" },
  { channel: "Referral", referrer: "blog.example.org", source: "", medium: "" },
];
const GEOS = [
  { country: "TW", region: "TW-TPE", city: "Taipei" },
  { country: "TW", region: "TW-KHH", city: "Kaohsiung" },
  { country: "JP", region: "JP-13", city: "Tokyo" },
  { country: "", region: "", city: "" },
];
const PAGES = ["/", "/pricing", "/pricing/pro", "/blog/a", "/blog/b", "/checkout"];
const CAMPAIGNS = ["brand", "generic", "autumn", ""];
const PLANS = ["pro", "basic", "addon"];
const CURRENCIES: readonly Currency[] = ["TWD", "TWD", "TWD", "USD", "JPY"];

const SIGNUP = "goal_signup02" as GoalId;
const PRICING = "goal_pricing02" as GoalId;
const PRO = "goal_proplan02" as GoalId;
const GOALS = new Map<GoalId, GoalRecord>([
  [SIGNUP, { id: SIGNUP, name: "Signup", matcher: { kind: "event", event: "signup", where: [] }, deletedAt: null }],
  [PRICING, { id: PRICING, name: "Pricing", matcher: { kind: "pageview", path: "/pricing*", where: [] }, deletedAt: null }],
  [PRO, { id: PRO, name: "Pro", matcher: { kind: "event", event: "purchase", where: [{ property: "plan", op: "is", values: ["pro"] }] }, deletedAt: null }],
]);
const FX: FxRate[] = [
  { day: "2026-01-01", currency: "USD", perUsd: 1 },
  { day: "2026-01-01", currency: "TWD", perUsd: 32 },
  { day: "2026-10-10", currency: "TWD", perUsd: 31 },
  { day: "2026-01-01", currency: "JPY", perUsd: 150 },
];

function generate(seed: Seed, random: ReturnType<typeof prng>): void {
  let order = 0;
  for (let person = 0; person < 70; person++) {
    const devices = random.chance(0.25) ? 2 : 1;
    const user = random.chance(0.4) ? `user-${person}` : undefined;
    const email = random.chance(0.2) ? `em_${person.toString(16).padStart(64, "e")}` : undefined;
    for (let device = 0; device < devices; device++) {
      const anon = `anon-${person}-${device}`;
      let identified = false;
      const sessions = 1 + random.int(4);
      for (let s = 0; s < sessions; s++) {
        const day = 1 + random.int(120);
        const start = Date.UTC(2026, 6, 3) + day * 86_400_000 + random.int(86_400_000);
        const source = random.pick(CHANNELS);
        const events: VisitEvent[] = [];
        const count = 1 + random.int(4);
        for (let e = 0; e < count; e++) {
          const roll = random.next();
          const geo = random.chance(0.1) ? random.pick(GEOS) : undefined;
          if (roll < 0.6) events.push({ path: random.pick(PAGES), after: e * 3, geo });
          else if (roll < 0.75) events.push({ name: "signup", after: e * 3, geo, properties: { plan: random.pick(PLANS) } });
          else if (roll < 0.95) {
            order++;
            const orderId = `R${random.chance(0.1) && order > 1 ? order - 1 : order}`;
            events.push({
              name: "purchase",
              after: e * 3,
              geo,
              properties: { plan: random.pick(PLANS) },
              revenue: { orderId, amount: 100 + random.int(5000), currency: random.pick(CURRENCIES) },
              emailKey: email && random.chance(0.5) ? email : undefined,
            });
          } else events.push({ name: "click_cta", after: e * 3, geo, properties: { button: random.pick(["hero", "nav"]), n: random.int(3) } });
        }
        seed.visit({
          who: identified && user ? user : anon,
          anon,
          at: new Date(start).toISOString(),
          channel: source.channel,
          referrer: source.referrer,
          utm: { source: source.source, medium: source.medium, campaign: source.source ? random.pick(CAMPAIGNS) : "" },
          landing: random.pick(PAGES),
          geo: random.pick(GEOS),
          hostname: random.chance(0.9) ? "shop.example.com" : "blog.example.com",
          events,
        });
        if (user && !identified && random.chance(0.5)) {
          seed.identify(anon, user, new Date(start + 30 * 60_000).toISOString());
          identified = true;
        }
      }
    }
    if (user && random.chance(0.3)) {
      order++;
      const at = Date.UTC(2026, 8, 1) + random.int(60) * 86_400_000;
      seed.serverEvent(user, new Date(at).toISOString(), { name: "purchase", properties: { plan: random.pick(PLANS) }, revenue: { orderId: `S${order}`, amount: 990, currency: "TWD" } });
    }
  }
}

function randomFilters(random: ReturnType<typeof prng>): NonNullable<ReportDefinitionInput["filters"]> {
  const filters: NonNullable<ReportDefinitionInput["filters"]> = [];
  const dimensions = Object.keys(DIMENSIONS) as DimensionName[];
  const valuesFor: Partial<Record<DimensionName | "plan", readonly string[]>> = {
    channel: CHANNELS.map((c) => c.channel),
    referrer: ["google.com", "line.me", "facebook.com", ""],
    utm_source: ["google", "facebook", "newsletter", ""],
    utm_medium: ["cpc", "email", ""],
    campaign: CAMPAIGNS,
    landing_page: PAGES,
    page: PAGES,
    country: ["TW", "JP", ""],
    region: ["TW-TPE", "TW-KHH"],
    city: ["Taipei", "Kaohsiung", "Tokyo"],
    event: ["signup", "purchase", "$pageview", "click_cta"],
    hostname: ["shop.example.com", "blog.example.com"],
    plan: PLANS,
  };
  const groups = random.int(3);
  for (let i = 0; i < groups; i++) {
    const property = random.chance(0.15);
    const dimension = property ? { property: "plan" } : random.pick(dimensions.filter((name) => valuesFor[name]));
    const values = valuesFor[property ? "plan" : (dimension as DimensionName)]!;
    const op = random.pick(OPERATORS);
    const value = random.pick(values);
    filters.push({
      dimension,
      op,
      values: op === "regex" ? [`^${value.slice(0, 3).replace(/[.$]/g, "\\$&")}`] : op === "contains" ? [value.slice(1, 4) || "a"] : [value, ...(random.chance(0.3) ? [random.pick(values)] : [])],
    });
  }
  return filters;
}

let deps: AnalyticsDeps;
let data: ReferenceData;

beforeAll(async () => {
  const ch = await testClickHouse();
  const pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, FX);
  const seed = new Seed(SITE);
  generate(seed, prng(20261101));
  await seed.write(pipeline);
  deps = {
    clickhouse: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")),
    goals: async (_, ids) => ids.flatMap((id) => (GOALS.get(id) ? [GOALS.get(id)!] : [])),
    now: () => NOW,
  };
  data = await referenceData(ch.owner, { chId: SITE, timezone: "Asia/Taipei", currency: "TWD" }, GOALS, FX);
}, 120_000);

function comparable(result: QueryResult) {
  const round = (value: unknown): unknown =>
    typeof value === "number" ? Math.round(value * 1e6) / 1e6 : Array.isArray(value) ? value.map(round) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, round(v)])) : value;
  const { meta, ...rest } = result as QueryResult & { meta: { direct?: unknown } };
  return round({ ...rest, direct: meta.direct ?? null });
}

const METRICS = ["visitors", "sessions", "pageviews", { goal: SIGNUP, measure: "conversions" }, { goal: PRICING, measure: "rate" }, { goal: PRO, measure: "conversions" }, "orders", "revenue", "paying_visitors", "revenue_rate", "revenue_per_visitor"] as const;
// Without the pageview goal, conversions come from the narrow conversion_events table instead of the raw events.
const METRICS_WITHOUT_PAGEVIEW_GOAL = METRICS.filter((metric) => typeof metric !== "object" || metric.goal !== PRICING);

describe("A10 property: random filters, reports and models agree with the reference", () => {
  const random = prng(7);
  const cases = Array.from({ length: 60 }, (_, index) => {
    const attribution = random.pick(ATTRIBUTION_MODELS);
    const filters = randomFilters(random);
    const ranking = random.chance(0.6);
    const dimensions = (Object.keys(DIMENSIONS) as DimensionName[]).filter((name) => attribution !== "first_touch" || "firstTouch" in DIMENSIONS[name]);
    const range = random.pick([{ from: "2026-10-01", to: "2026-10-31" }, { from: "2026-09-15", to: "2026-10-14" }, { from: "2026-08-01", to: "2026-10-31" }]);
    const metrics = random.chance(0.5) ? [...METRICS] : [...METRICS_WITHOUT_PAGEVIEW_GOAL];
    const definition: ReportDefinitionInput = ranking
      ? { range, filters, attribution, report: { kind: "ranking", dimension: random.chance(0.15) && attribution !== "first_touch" ? { property: "plan" } : random.pick(dimensions), metrics, sort: random.pick(["visitors", "revenue", "orders"] as const), order: random.pick(["asc", "desc"] as const), limit: 3 + random.int(10) } }
      : { range, filters, attribution, report: { kind: "trend", interval: random.pick(["day", "week", "month"] as const), metrics } };
    return { index, definition };
  });
  const steps = [
    { match: { kind: "pageview", path: "/pricing*" } },
    { match: { kind: "pageview", path: "/" } },
    { goal: SIGNUP },
    { match: { kind: "event", event: "purchase" } },
    { match: { kind: "event", event: "click_cta", where: [{ property: "button", op: "is", values: ["hero"] }] } },
    { match: { kind: "pageview", path: "/blog/*" } },
  ] as const;
  for (let index = 60; index < 90; index++) {
    const attribution = random.pick(ATTRIBUTION_MODELS);
    const count = 2 + random.int(3);
    const chosen = Array.from({ length: count }, () => random.pick(steps));
    const dimensions = (Object.keys(DIMENSIONS) as DimensionName[]).filter((name) => attribution !== "first_touch" || "firstTouch" in DIMENSIONS[name]);
    const breakdown = random.chance(0.6) ? (random.chance(0.1) && attribution !== "first_touch" ? { property: "plan" } : random.pick(dimensions)) : undefined;
    cases.push({
      index,
      definition: {
        range: random.pick([{ from: "2026-10-01", to: "2026-10-31" }, { from: "2026-08-15", to: "2026-10-14" }]),
        filters: randomFilters(random),
        attribution,
        report: { kind: "funnel", steps: chosen as never, window: { days: random.pick([1, 7, 30, 90]) }, ...(breakdown ? { breakdown, breakdownLimit: 5 + random.int(10) } : {}) },
      },
    });
  }
  for (const { index, definition } of cases) {
    test(`case ${index}: ${definition.report.kind} under ${definition.attribution} with ${definition.filters?.length ?? 0} filters`, async () => {
      const parsed = reportDefinitionSchema.parse(definition);
      const actual = await runQuery(deps, siteHandle(SITE), parsed);
      const expected = evaluateReference(data, parsed, NOW);
      expect(comparable(actual)).toEqual(comparable(expected));
    });
  }
});
