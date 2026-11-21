import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { analyticsClickHouse } from "../analytics/index.js";
import { createClickHouseHttp } from "../clickhouse/http.js";
import { searchConsoleConnections, sites } from "../schema/index.js";
import { addDays, googleToday, GrantRevoked, type Property, type SearchConsoleApi, sealer, stateSigner, syncSearchConsole } from "../search-console/index.js";
import { Seed } from "../test/analytics-seed.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { createRoleUser, roleCredentials, testClickHouse, type TestClickHouse } from "../test/clickhouse.js";

/**
 * Google Search Console end to end against a fake Google: an admin connects through the OAuth
 * callback, the import writes Search Analytics rows into ClickHouse and keeps the newest copy of
 * each day, and searchKeywords reads them back with each query's share of its landing pages' revenue.
 */
const DAY = 86_400_000;
const SECRET = "test-app-secret";
let ch: TestClickHouse;
let app: TestApp;
let orgId: string;
let siteId: string;
let chId: number;
let now = new Date();

/** Google's days (Pacific time), counted from the spec's start, which later steps move past. */
const today = googleToday(now);
const day = (daysAgo: number) => addDays(today, -daysAgo);

/** Google as the integration sees it: a grant, the account's properties, and rows the spec sets per day. */
const google = {
  properties: [{ url: "sc-domain:senshop.tw", permission: "siteOwner" }, { url: "https://other.example/", permission: "siteFullUser" }] as Property[],
  rowsByDay: new Map<string, { query: string; page: string; clicks: number; impressions: number; position: number }[]>(),
  revoked: false,
  revokedTokens: [] as string[],
  requests: [] as { from: string; to: string }[],
};

const fakeGoogle: SearchConsoleApi = {
  authorizationUrl: (state) => `https://accounts.google.test/auth?state=${encodeURIComponent(state)}`,
  exchange: async (code) => ({ refreshToken: `refresh-${code}`, email: "owner@senshop.tw" }),
  accessToken: async (refreshToken) => {
    if (google.revoked) throw new GrantRevoked("revoked");
    return `access-${refreshToken}`;
  },
  revoke: async (refreshToken) => void google.revokedTokens.push(refreshToken),
  properties: async () => google.properties,
  rows: async (_token, _property, request) => {
    google.requests.push({ from: request.from, to: request.to });
    return [...google.rowsByDay]
      .filter(([rowDay]) => rowDay >= request.from && rowDay <= request.to)
      .flatMap(([rowDay, rows]) => rows.map((row) => ({ day: rowDay, ...row })));
  },
};

const kit = { google: fakeGoogle, sealer: sealer(SECRET), signer: stateSigner(SECRET) };
const sync = () => syncSearchConsole({ db: app.db, control: createClickHouseHttp(roleCredentials(ch, "tallyo_control")), google: fakeGoogle, sealer: kit.sealer, now });

beforeAll(async () => {
  ch = await testClickHouse();
  const pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await createRoleUser(ch, "tallyo_control");
  app = await startApp({
    analytics: uncached(analyticsClickHouse(roleCredentials(ch, "tallyo_analytics"))),
    control: createClickHouseHttp(roleCredentials(ch, "tallyo_control")),
    searchConsole: kit,
    now: () => now,
  });
  await addUsers(app.db, { id: "owner", email: "owner@senshop.tw" }, { id: "viewer", email: "viewer@senshop.tw" }, { id: "other", email: "other@senshop.tw" });
  orgId = (await app.as("owner").call("createOrg", { name: "Senshop" })).id;
  siteId = (await app.as("owner", orgId).call("createSite", { name: "Senshop", domain: "www.senshop.tw" })).id;
  const [row] = await app.db.select({ chId: sites.chId }).from(sites).where(eq(sites.id, siteId));
  chId = row!.chId;

  // Google organic visits that landed on two products and paid 1,000 and 300.
  const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * DAY).toISOString();
  const seed = new Seed(chId);
  seed.visit({ who: "a", at: at(3), channel: "Organic Search", referrer: "google.com.tw", landing: "/products/teapot", events: [{ path: "/products/teapot" }, { name: "purchase", after: 2, revenue: { orderId: "O1", amount: 1000, currency: "TWD" } }] });
  seed.visit({ who: "b", at: at(4), channel: "Organic Search", referrer: "google.com", landing: "/products/mug", events: [{ path: "/products/mug" }, { name: "purchase", after: 2, revenue: { orderId: "O2", amount: 300, currency: "TWD" } }] });
  seed.visit({ who: "c", at: at(4), channel: "Paid Social", referrer: "facebook.com", landing: "/products/mug", events: [{ path: "/products/mug" }, { name: "purchase", after: 2, revenue: { orderId: "O3", amount: 5000, currency: "TWD" } }] });
  await seed.write(pipeline);

  google.rowsByDay.set(day(3), [
    { query: "茶壺推薦", page: "https://www.senshop.tw/products/teapot", clicks: 30, impressions: 600, position: 3 },
    { query: "鑄鐵壺", page: "https://www.senshop.tw/products/teapot", clicks: 10, impressions: 400, position: 6 },
    { query: "鑄鐵壺", page: "https://www.senshop.tw/products/mug", clicks: 5, impressions: 100, position: 9 },
    { query: "別的網站", page: "https://blog.other.tw/x", clicks: 99, impressions: 999, position: 1 },
  ]);
  google.rowsByDay.set(day(4), [{ query: "馬克杯", page: "https://www.senshop.tw/products/mug?utm=x", clicks: 15, impressions: 300, position: 4.5 }]);
}, 60_000);

afterAll(() => app?.close());

/** The steps change the stored rows under the same query, which the shared result cache would otherwise answer. */
function uncached(analytics: ReturnType<typeof analyticsClickHouse>): ReturnType<typeof analyticsClickHouse> {
  return { ...analytics, run: (query, options) => analytics.run(query, { ...options, cacheSeconds: 0 }) };
}

async function connect(user: string): Promise<Response> {
  const { url } = await app.as("owner", orgId).call("connectSearchConsole", { siteId, returnTo: `/sites/${siteId}/distribution?range=30d` });
  const state = new URL(url).searchParams.get("state")!;
  return app.fetch(new Request(`http://app.test/integrations/google/callback?code=granted&state=${encodeURIComponent(state)}`, { headers: { "x-test-user": user } }));
}

describe("Google Search Console", () => {
  test("a site starts unconnected; a viewer cannot start connecting it", async () => {
    expect(await app.as("owner", orgId).call("getSearchConsole", { siteId })).toEqual({ available: true, status: "not_connected", property: null, googleEmail: null, connectedAt: null, syncedFrom: null, syncedTo: null });
    await addMember("viewer", "viewer");
    await expect(app.as("viewer", orgId).call("connectSearchConsole", { siteId, returnTo: "/" })).rejects.toThrow(/Unknown action/);
  });

  test("only the admin who started it can finish the grant; it picks the property matching the domain, returns to where it started and imports the latest weeks at once", async () => {
    expect((await connect("other")).status).toBe(400);
    const response = await connect("owner");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`http://app.test/sites/${siteId}/distribution?range=30d&searchConsole=connected`);
    expect(await app.as("owner", orgId).call("getSearchConsole", { siteId })).toMatchObject({ status: "importing", property: "sc-domain:senshop.tw", googleEmail: "owner@senshop.tw" });
    expect(await app.as("viewer", orgId).call("getSearchConsole", { siteId })).toMatchObject({ status: "importing", googleEmail: null });
    await app.settled();
    expect(google.requests).toEqual([{ from: day(28), to: day(1) }]);
    expect(await app.as("viewer", orgId).call("getSearchConsole", { siteId })).toMatchObject({ status: "ready", syncedFrom: day(28), syncedTo: day(1) });
    const [stored] = await app.db.select({ token: searchConsoleConnections.refreshToken }).from(searchConsoleConnections);
    expect(stored!.token).not.toContain("refresh-granted");
    expect(await kit.sealer.open(stored!.token)).toBe("refresh-granted");
  });

  test("the import writes the site's own rows, and the keywords carry clicks, CTR, position and their share of their pages' Google organic revenue", async () => {
    const keywords = await app.as("viewer", orgId).call("searchKeywords", { siteId, range: { last: "30d" } });
    expect(keywords.rows).toEqual([
      // teapot earned 1,000 over 40 clicks; mug 300 (the paid social order is not Google's) over 20.
      { query: "茶壺推薦", clicks: 30, impressions: 600, ctr: 0.05, position: 3, revenue: 750 },
      { query: "鑄鐵壺", clicks: 15, impressions: 500, ctr: 0.03, position: 6.6, revenue: 325 },
      { query: "馬克杯", clicks: 15, impressions: 300, ctr: 0.05, position: 4.5, revenue: 225 },
    ]);
    expect(keywords).toMatchObject({ totals: { clicks: 60, impressions: 1400, revenue: 1300 }, lastDay: day(3), currency: "TWD", truncated: false, ignoredFilters: false });

    const byRevenue = await app.as("viewer", orgId).call("searchKeywords", { siteId, range: { last: "30d" }, sort: "revenue" });
    expect(byRevenue.rows.map((row) => row.query)).toEqual(["茶壺推薦", "鑄鐵壺", "馬克杯"]);
  });

  test("a range after Google's newest day has no rows, and says how far Google's data goes", async () => {
    const today = await app.as("viewer", orgId).call("searchKeywords", { siteId, range: { preset: "today" } });
    expect(today).toMatchObject({ rows: [], lastDay: null, latestDay: day(3) });
    expect(today.range.to > today.latestDay!).toBe(true);
  });

  test("a page filter keeps the searches that landed there; other filters are reported as not applied", async () => {
    const keywords = await app.as("viewer", orgId).call("searchKeywords", {
      siteId,
      range: { last: "30d" },
      filters: [
        { dimension: "landing_page", op: "is", values: ["/products/mug"] },
        { dimension: "country", op: "is", values: ["TW"] },
      ],
    });
    expect(keywords.rows.map((row) => [row.query, row.clicks])).toEqual([
      ["馬克杯", 15],
      ["鑄鐵壺", 5],
    ]);
    expect(keywords.ignoredFilters).toBe(true);
  });

  test("history is imported 28 days at a time back to 16 months, then the newest days are refetched and replace their earlier copy", async () => {
    for (let step = 0; step < 20; step++) await sync();
    const state = await app.as("owner", orgId).call("getSearchConsole", { siteId });
    expect(state.syncedFrom! <= day(480)).toBe(true);
    google.requests.length = 0;
    await sync();
    expect(google.requests).toEqual([]);

    google.rowsByDay.set(day(3), [{ query: "茶壺推薦", page: "https://www.senshop.tw/products/teapot", clicks: 32, impressions: 640, position: 3 }]);
    now = new Date(now.getTime() + 7 * 3_600_000);
    await sync();
    expect(google.requests).toHaveLength(1);
    const keywords = await app.as("viewer", orgId).call("searchKeywords", { siteId, range: { last: "30d" } });
    // Day 3's new copy replaced the old one whole, so 鑄鐵壺, which it no longer lists, is gone.
    expect(keywords.rows.map((row) => [row.query, row.clicks])).toEqual([
      ["茶壺推薦", 32],
      ["馬克杯", 15],
    ]);
  });

  test("in the first week a finished walk through history starts over once a day, since Google may fill a new property's past late; not after", async () => {
    const start = now.getTime();
    const walks = () => google.requests.filter((request) => request.to !== addDays(googleToday(now), -1));
    const drain = async () => {
      for (let step = 0; step < 25; step++) await sync();
    };

    now = new Date(start + 18 * 3_600_000);
    google.requests.length = 0;
    await drain();
    expect(walks()[0]).toEqual({ from: addDays(googleToday(now), -32), to: addDays(googleToday(now), -5) });
    expect(walks().at(-1)!.from <= addDays(googleToday(now), -480)).toBe(true);

    google.requests.length = 0;
    await drain();
    expect(google.requests).toEqual([]);

    now = new Date(start + 7 * 86_400_000);
    google.requests.length = 0;
    await drain();
    expect(walks()).toEqual([]);
    expect(google.requests).toHaveLength(1);
  });

  test("a grant Google refuses marks the site revoked; disconnecting gives the grant back and forgets the rows", async () => {
    google.revoked = true;
    now = new Date(now.getTime() + 7 * 3_600_000);
    expect(await sync()).toMatchObject({ synced: 0, failed: 1 });
    expect(await app.as("owner", orgId).call("getSearchConsole", { siteId })).toMatchObject({ status: "revoked" });
    await expect(app.as("viewer", orgId).call("searchKeywords", { siteId })).rejects.toMatchObject({ code: "not_found" });

    google.revoked = false;
    expect(await app.as("owner", orgId).call("disconnectSearchConsole", { siteId })).toEqual({ disconnected: true });
    expect(google.revokedTokens).toEqual(["refresh-granted"]);
    expect(await app.as("owner", orgId).call("getSearchConsole", { siteId })).toMatchObject({ status: "not_connected" });
    const [left] = await ch.owner.select<{ n: string }>(`SELECT count() AS n FROM search_console_rows WHERE site_id = ${chId}`, new Map());
    expect(left!.n).toBe("0");
  });

  test("an account without a property for the domain connects and is asked to choose one", async () => {
    google.properties = [{ url: "https://other.example/", permission: "siteFullUser" }];
    const response = await connect("owner");
    expect(response.headers.get("location")).toContain("searchConsole=choose");
    expect(await app.as("owner", orgId).call("getSearchConsole", { siteId })).toMatchObject({ status: "choose_property", property: null });
    await expect(app.as("owner", orgId).call("setSearchConsoleProperty", { siteId, property: "sc-domain:unrelated.tw" })).rejects.toMatchObject({ code: "invalid_input" });
    await app.as("owner", orgId).call("setSearchConsoleProperty", { siteId, property: "https://other.example/" });
    await app.settled();
    expect(await app.as("owner", orgId).call("getSearchConsole", { siteId })).toMatchObject({ status: "ready", property: "https://other.example/" });
  });
});

async function addMember(userId: string, role: "viewer" | "admin"): Promise<void> {
  await app.as("owner", orgId).call("inviteMember", { email: `${userId}@senshop.tw`, role });
  const token = /\/invite\/(\w+)/.exec(app.mail.at(-1)!.text)![1]!;
  await app.as(userId).call("acceptInvitation", { token });
}
