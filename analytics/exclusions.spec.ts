import { beforeAll, describe, expect, test } from "vitest";

import { excludePersons, Seed, siteHandle, writeFxRates } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, testClickHouse } from "../test/clickhouse.js";
import { analyticsClickHouse } from "./clickhouse.js";
import type { AnalyticsDeps } from "./engine.js";
import { runQuery } from "./engine.js";
import { liveEvents } from "./live-events.js";
import { liveVisitors } from "./live.js";
import { type ReportDefinitionInput, reportDefinitionSchema, type TrendResult } from "./model.js";
import { listVisitors, visitorProfile, type VisitorListRequest } from "./visitors.js";
import { recentEvents, visitorsNow } from "./widgets.js";

/**
 * An excluded visitor leaves every read: the site with them excluded answers exactly as a site
 * that never saw them, over a real ClickHouse as the analytics user.
 */
const WITH = 81;
const WITHOUT = 82;
const PHONE = "0193a6f2-7c1e-7b40-9f00-00000000e001";
const LAPTOP = "0193a6f2-7c1e-7b40-9f00-00000000e002";
const GUEST = "0193a6f2-7c1e-7b40-9f00-00000000e003";
const BUYER = "0193a6f2-7c1e-7b40-9f00-00000000e004";
const NOW = new Date("2026-11-12T10:42:00+08:00");
const RANGE = { from: "2026-11-01", to: "2026-11-12" };
const VISITS = ["visitors", "sessions", "pageviews", "events", "bounce_rate", "orders", "revenue", "paying_visitors", "revenue_per_visitor"] as const;
const REPORTS: readonly ReportDefinitionInput[] = [
  { range: RANGE, report: { kind: "trend", interval: "day", metrics: [...VISITS] } },
  { range: RANGE, report: { kind: "ranking", dimension: "channel", metrics: [...VISITS] } },
  { range: RANGE, attribution: "first_touch", report: { kind: "ranking", dimension: "channel", metrics: [...VISITS] } },
  { range: RANGE, attribution: "converting_session", report: { kind: "ranking", dimension: "source", metrics: ["revenue", "visitors"] } },
  { range: RANGE, report: { kind: "ranking", dimension: "page", metrics: ["visitors", "pageviews"] } },
  { range: RANGE, report: { kind: "ranking", dimension: "event", metrics: ["events", "visitors"] } },
  { range: RANGE, filters: [{ dimension: "page", op: "contains", values: ["/"] }], report: { kind: "trend", interval: "day", metrics: [...VISITS] } },
  {
    range: RANGE,
    report: { kind: "funnel", steps: [{ match: { kind: "pageview", path: "/*", where: [] } }, { match: { kind: "event", event: "purchase", where: [] } }], breakdown: "channel" },
  },
];
const request = (patch: Partial<VisitorListRequest> = {}): VisitorListRequest => ({ range: RANGE, filters: [], kind: "all", search: "", limit: 50, goals: [], ...patch });

let deps: AnalyticsDeps;
let excluded: string;

function seedOthers(seed: Seed): void {
  seed.visit({ who: GUEST, at: "2026-11-11T20:00:00+08:00", channel: "Direct", geo: { country: "JP", region: "JP-13", city: "Tokyo" }, events: [{ path: "/pricing" }, { path: "/products/hinoki-soap", after: 2 }] });
  seed.visit({
    who: BUYER,
    at: "2026-11-12T10:30:00+08:00",
    channel: "Organic Search",
    referrer: "google.com",
    events: [{ path: "/checkout" }, { name: "purchase", after: 4, revenue: { orderId: "B20001", amount: 640, currency: "TWD" } }],
  });
}

beforeAll(async () => {
  const ch = await testClickHouse();
  const pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, [
    { day: "2026-01-01", currency: "USD", perUsd: 1 },
    { day: "2026-01-01", currency: "TWD", perUsd: 32 },
  ]);
  const seed = new Seed(WITH);
  // The excluded person, on two devices merged by an identify: Instagram on a laptop, then a phone that buys.
  seed.visit({ who: LAPTOP, at: "2026-11-02T21:14:00+08:00", channel: "Organic Social", referrer: "instagram.com", landing: "/lp/mia-picks", events: [{ path: "/lp/mia-picks" }, { path: "/sign-up", after: 3 }] });
  const phone = seed.visit({ who: PHONE, at: "2026-11-12T10:29:00+08:00", channel: "Paid Search", referrer: "google.com", landing: "/blog/cast-iron", events: [{ path: "/blog/cast-iron" }, { name: "add_to_cart", after: 6 }] });
  seed.identify(PHONE, "u_staff", "2026-11-12T10:36:00+08:00");
  seed.visit({ who: "u_staff", anon: PHONE, session: phone, at: "2026-11-12T10:37:00+08:00", events: [{ path: "/checkout" }, { name: "purchase", after: 4, revenue: { orderId: "A10293", amount: 1280, currency: "TWD" } }] });
  seed.identify(LAPTOP, "u_staff", "2026-11-12T10:38:00+08:00");
  seedOthers(seed);
  await seed.write(pipeline);
  const without = new Seed(WITHOUT);
  seedOthers(without);
  await without.write(pipeline);
  deps = { clickhouse: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")), goals: async () => [], now: () => NOW };
  const staff = (await listVisitors(deps, siteHandle(WITH), request({ kind: "users" }))).visitors[0]!;
  expect(staff.userId).toBe("u_staff");
  excluded = staff.id;
  await excludePersons(ch.owner, WITH, [excluded]);
}, 60_000);

const excluding = () => siteHandle(WITH, "Asia/Taipei", "TWD", { excludedVisitors: 1 });

describe("an excluded visitor", () => {
  test("leaves every report, as if the site never saw them", async () => {
    for (const input of REPORTS) {
      const definition = reportDefinitionSchema.parse(input);
      const { meta: _, ...actual } = (await runQuery(deps, excluding(), definition)) as unknown as { meta: unknown };
      const { meta: __, ...expected } = (await runQuery(deps, siteHandle(WITHOUT), definition)) as unknown as { meta: unknown };
      expect(actual, JSON.stringify(input)).toEqual(expected);
    }
  });

  test("still counts before the exclusion", async () => {
    const definition = reportDefinitionSchema.parse({ range: RANGE, report: { kind: "trend", interval: "day", metrics: ["visitors", "revenue"] } });
    const before = (await runQuery(deps, siteHandle(WITH), definition)) as TrendResult;
    const after = (await runQuery(deps, excluding(), definition)) as TrendResult;
    expect(before.totals).toMatchObject({ visitors: 3, revenue: 1920 });
    expect(after.totals).toMatchObject({ visitors: 2, revenue: 640 });
  });

  test("leaves the visitor list, and their own page answers that they are not found", async () => {
    const list = await listVisitors(deps, excluding(), request());
    expect(list.visitors.map((visitor) => visitor.anonymousId ?? visitor.userId)).toEqual([BUYER, GUEST]);
    expect(list.counts).toEqual({ all: 2, anonymous: 2, users: 0 });
    expect(await visitorProfile(deps, excluding(), excluded)).toBeNull();
  });

  test("leaves live views and widgets", async () => {
    const feed = { since: new Date("2026-11-01T00:00:00+08:00"), orders: true, goals: [], pageviews: true, limit: 50 };
    const read = (site: ReturnType<typeof siteHandle>) =>
      Promise.all([liveVisitors(deps, site), liveEvents(deps, site), visitorsNow(deps, site, null), recentEvents(deps, site, feed)]);
    const [[live, events, now, recent], [liveWithout, eventsWithout, nowWithout, recentWithout]] = await Promise.all([read(excluding()), read(siteHandle(WITHOUT))]);
    expect(live).toEqual(liveWithout);
    expect(now).toBe(nowWithout);
    expect(JSON.stringify(events)).not.toContain("u_staff");
    expect(JSON.stringify(events)).not.toContain(PHONE);
    expect(recent.length).toBe(recentWithout.length);
    expect(events.events?.length ?? JSON.stringify(events).length).toBe(eventsWithout.events?.length ?? JSON.stringify(eventsWithout).length);
  });
});
