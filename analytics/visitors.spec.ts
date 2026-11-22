import { beforeAll, describe, expect, test } from "vitest";

import { Seed, siteHandle, writeFxRates } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, testClickHouse } from "../test/clickhouse.js";
import { analyticsClickHouse } from "./clickhouse.js";
import type { AnalyticsDeps } from "./engine.js";
import { listVisitors, visitorProfile, visitorTimeline, type VisitorGoal, type VisitorListRequest } from "./visitors.js";

/** The visitor list and one visitor's history, over a real ClickHouse as the analytics user. */
const SITE = 71;
const OTHER = 72;
const PHONE = "0193a6f2-7c1e-7b40-9f00-00000000a001";
const LAPTOP = "0193a6f2-7c1e-7b40-9f00-00000000a002";
const GUEST = "0193a6f2-7c1e-7b40-9f00-00000000b001";
const TOKYO = "0193a6f2-7c1e-7b40-9f00-00000000c001";
const IPHONE = { browser: "Safari", os: "iOS", device: "Mobile" };
const MAC = { browser: "Chrome", os: "macOS", device: "Desktop" };
const GOALS: readonly VisitorGoal[] = [
  { name: "完成付款", matcher: { kind: "event", event: "purchase", where: [] } },
  { name: "看價格", matcher: { kind: "pageview", path: "/pricing*", where: [] } },
];
const NOW = new Date("2026-11-12T10:42:00+08:00");
const RANGE = { from: "2026-11-01", to: "2026-11-12" };
const request = (patch: Partial<VisitorListRequest> = {}): VisitorListRequest => ({ range: RANGE, filters: [], kind: "all", search: "", limit: 50, goals: GOALS, ...patch });

let deps: AnalyticsDeps;

beforeAll(async () => {
  const ch = await testClickHouse();
  const pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await writeFxRates(ch.owner, [
    { day: "2026-01-01", currency: "USD", perUsd: 1 },
    { day: "2026-01-01", currency: "TWD", perUsd: 32 },
  ]);
  const seed = new Seed(SITE);
  // The same person: first on a laptop from Instagram, later on a phone from Google, identified there, then buys.
  seed.visit({ who: LAPTOP, at: "2026-11-02T21:14:00+08:00", channel: "Organic Social", referrer: "instagram.com", landing: "/lp/mia-picks", client: MAC, events: [{ path: "/lp/mia-picks" }, { path: "/sign-up", after: 3 }] });
  const phone = seed.visit({ who: PHONE, at: "2026-11-12T10:29:00+08:00", channel: "Organic Search", referrer: "google.com", landing: "/blog/cast-iron", client: IPHONE, events: [{ path: "/blog/cast-iron" }, { name: "add_to_cart", after: 6, properties: { product_id: "pan-26" } }] });
  seed.identify(PHONE, "u_4821", "2026-11-12T10:36:00+08:00");
  seed.visit({ who: "u_4821", anon: PHONE, session: phone, at: "2026-11-12T10:37:00+08:00", client: IPHONE, events: [{ path: "/checkout" }, { name: "purchase", after: 4, revenue: { orderId: "A10293", amount: 1280, currency: "TWD" } }] });
  seed.identify(LAPTOP, "u_4821", "2026-11-12T10:38:00+08:00");
  // An anonymous guest in Japan, and one only seen before the range.
  seed.visit({ who: GUEST, at: "2026-11-11T20:00:00+08:00", channel: "Direct", geo: { country: "JP", region: "JP-13", city: "Tokyo" }, client: MAC, events: [{ path: "/pricing" }, { path: "/products/hinoki-soap", after: 2 }] });
  seed.visit({ who: TOKYO, at: "2026-10-20T20:00:00+08:00", events: [{ path: "/" }] });
  await seed.write(pipeline);
  const other = new Seed(OTHER);
  other.visit({ who: GUEST, at: "2026-11-11T09:00:00+08:00", events: [{ path: "/elsewhere" }] });
  await other.write(pipeline);
  deps = { clickhouse: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")), goals: async () => [], now: () => NOW };
}, 60_000);

describe("visitor list", () => {
  test("lists the range's people latest first, devices merged, with what they last did", async () => {
    const list = await listVisitors(deps, siteHandle(SITE), request());
    expect(list.counts).toEqual({ all: 2, anonymous: 1, users: 1 });
    expect(list.truncated).toBe(false);
    const [user, guest] = list.visitors;
    expect(user).toMatchObject({
      userId: "u_4821",
      online: true,
      browser: "Safari",
      device: "Mobile",
      city: "Taipei",
      latest: { kind: "goal", label: "完成付款" },
      firstSource: "instagram.com · Organic Social",
      visits: 2,
      revenue: 1280,
    });
    expect(guest).toMatchObject({ userId: null, anonymousId: GUEST, online: false, country: "JP", latest: { kind: "pageview", label: "/products/hinoki-soap" }, visits: 1, revenue: 0 });
  });

  test("counts each person's visits and revenue over all history, as their page does, whatever the range or filters", async () => {
    const today = await listVisitors(deps, siteHandle(SITE), request({ range: { from: "2026-11-12", to: "2026-11-12" }, kind: "users" }));
    const [user] = today.visitors;
    expect(user).toMatchObject({ userId: "u_4821", visits: 2, revenue: 1280 });
    expect(await visitorProfile(deps, siteHandle(SITE), user!.id)).toMatchObject({ visits: 2, revenue: 1280 });
    const fromInstagram = await listVisitors(deps, siteHandle(SITE), request({ filters: [{ dimension: "channel", op: "is", values: ["Organic Social"] }] }));
    expect(fromInstagram.visitors).toEqual([expect.objectContaining({ id: user!.id, visits: 2, revenue: 1280 })]);
  });

  test("keeps anonymous visitors or users, and counts both before the choice", async () => {
    const users = await listVisitors(deps, siteHandle(SITE), request({ kind: "users" }));
    expect(users.visitors.map((visitor) => visitor.userId)).toEqual(["u_4821"]);
    expect(users.counts).toEqual({ all: 2, anonymous: 1, users: 1 });
    const anonymous = await listVisitors(deps, siteHandle(SITE), request({ kind: "anonymous" }));
    expect(anonymous.visitors.map((visitor) => visitor.anonymousId)).toEqual([GUEST]);
  });

  test("a filter keeps the people with a matching visit; search matches a user id, page or event", async () => {
    const japan = await listVisitors(deps, siteHandle(SITE), request({ filters: [{ dimension: "country", op: "is", values: ["JP"] }] }));
    expect(japan.visitors.map((visitor) => visitor.anonymousId)).toEqual([GUEST]);
    expect((await listVisitors(deps, siteHandle(SITE), request({ search: "4821" }))).visitors.map((visitor) => visitor.userId)).toEqual(["u_4821"]);
    expect((await listVisitors(deps, siteHandle(SITE), request({ search: "HINOKI" }))).visitors.map((visitor) => visitor.anonymousId)).toEqual([GUEST]);
    expect((await listVisitors(deps, siteHandle(SITE), request({ search: "add_to_cart" }))).visitors).toHaveLength(1);
  });

  test("a segment keeps the people an overview number counts", async () => {
    const ids = async (patch: Partial<VisitorListRequest>) => (await listVisitors(deps, siteHandle(SITE), request(patch))).visitors.map((visitor) => visitor.userId ?? visitor.anonymousId);
    expect(await ids({ segment: "paying" })).toEqual(["u_4821"]);
    expect(await ids({ segment: "paying", filters: [{ dimension: "country", op: "is", values: ["JP"] }] })).toEqual([]);
    expect(await ids({ segment: "online" })).toEqual(["u_4821"]);
    expect(await ids({ segment: { goal: GOALS[1]!.matcher } })).toEqual([GUEST]);
    expect(await ids({ segment: { goal: null } })).toEqual([]);
    expect(await ids({ segment: "bounced" })).toEqual([]);
    expect(await ids({ segment: "bounced", range: { from: "2026-10-01", to: "2026-11-12" } })).toEqual([TOKYO]);
    const paying = await listVisitors(deps, siteHandle(SITE), request({ segment: "paying" }));
    expect(paying.counts).toEqual({ all: 1, anonymous: 0, users: 1 });
  });

  test("the limit cuts the list and says so", async () => {
    const list = await listVisitors(deps, siteHandle(SITE), request({ limit: 1 }));
    expect(list.visitors).toHaveLength(1);
    expect(list.truncated).toBe(true);
  });

  test("an offset turns the page", async () => {
    const second = await listVisitors(deps, siteHandle(SITE), request({ limit: 1, offset: 1 }));
    expect(second.visitors.map((visitor) => visitor.anonymousId)).toEqual([GUEST]);
    expect(second.truncated).toBe(false);
    expect(second.counts.all).toBe(2);
  });

  test("never lists another site's visitors", async () => {
    const list = await listVisitors(deps, siteHandle(OTHER), request());
    expect(list.visitors.map((visitor) => visitor.anonymousId)).toEqual([GUEST]);
    expect(list.visitors[0]!.latest).toEqual({ kind: "pageview", label: "/elsewhere" });
  });
});

describe("one visitor", () => {
  const userIdOf = async () => (await listVisitors(deps, siteHandle(SITE), request({ kind: "users" }))).visitors[0]!.id;

  test("the profile covers all their history and the browsers merged into them", async () => {
    const profile = await visitorProfile(deps, siteHandle(SITE), await userIdOf());
    expect(profile).toMatchObject({
      userId: "u_4821",
      online: true,
      currentPage: "/checkout",
      visits: 2,
      revenue: 1280,
      currency: "TWD",
      latest: { browser: "Safari", os: "iOS", device: "Mobile", city: "Taipei" },
      first: { at: "2026-11-02T13:14:00.000Z", source: "instagram.com · Organic Social", landingPage: "/lp/mia-picks" },
    });
    expect(profile!.browsers.map((browser) => [browser.id, browser.browser])).toEqual([
      [LAPTOP, "Chrome"],
      [PHONE, "Safari"],
    ]);
  });

  test("an anonymous visitor has no merged browsers; an unknown id has no profile", async () => {
    const guest = (await listVisitors(deps, siteHandle(SITE), request({ kind: "anonymous" }))).visitors[0]!;
    const profile = await visitorProfile(deps, siteHandle(SITE), guest.id);
    expect(profile).toMatchObject({ userId: null, anonymousId: GUEST, online: false, currentPage: null, browsers: [] });
    expect(await visitorProfile(deps, siteHandle(SITE), "12345")).toBeNull();
    expect(await visitorProfile(deps, siteHandle(OTHER), guest.id)).toMatchObject({ anonymousId: GUEST, visits: 1 });
  });

  test("the timeline is every device's events newest first, each visit's entry with its source", async () => {
    const { events, next } = await visitorTimeline(deps, siteHandle(SITE), await userIdOf(), { goals: GOALS });
    expect(next).toBeNull();
    expect(events.map((event) => [event.kind, event.kind === "goal" ? event.goal : event.kind === "event" || event.kind === "identify" ? event.name : event.path])).toEqual([
      ["goal", "完成付款"],
      ["pageview", "/checkout"],
      ["identify", "u_4821"],
      ["event", "add_to_cart"],
      ["pageview", "/blog/cast-iron"],
      ["entry", "/blog/cast-iron"],
      ["pageview", "/sign-up"],
      ["pageview", "/lp/mia-picks"],
      ["entry", "/lp/mia-picks"],
    ]);
    const purchase = events.find((event) => event.kind === "goal")!;
    expect(purchase.revenue).toEqual({ amount: 1280, currency: "TWD", orderId: "A10293" });
    expect(events.find((event) => event.kind === "event")!.properties).toEqual({ product_id: "pan-26" });
    expect(events.filter((event) => event.kind === "entry").map((event) => event.source)).toEqual(["google.com · Organic Search", "instagram.com · Organic Social"]);
  });

  test("pages back with next", async () => {
    const { events } = await visitorTimeline(deps, siteHandle(SITE), await userIdOf(), { goals: GOALS, before: new Date("2026-11-12T02:30:00Z") });
    expect(events.map((event) => event.path)).toEqual(["/blog/cast-iron", "/blog/cast-iron", "/sign-up", "/lp/mia-picks", "/lp/mia-picks"]);
  });
});
