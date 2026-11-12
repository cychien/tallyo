import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";

import { notificationDeps } from "../actions/notifications.js";
import { analyticsClickHouse } from "../analytics/index.js";
import type { ClickHouseHttp } from "../clickhouse/index.js";
import { billingAccounts, notifications, sites } from "../schema/index.js";
import { Seed } from "../test/analytics-seed.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { createRoleUser, roleCredentials, testClickHouse } from "../test/clickhouse.js";
import { flushClosed, minute, resetDetection } from "./index.js";
import { base64url, fromBase64url, generateVapidKeys } from "./web-push.js";

/**
 * Notifications end to end on the real server and a real ClickHouse: the pipeline's nudge, the
 * detectors, the ledger, merging, audiences, preferences, the bell and Web Push.
 */
let app: TestApp;
let pipeline: ClickHouseHttp;
let orgId: string;
let siteId: string;
let chId: number;
const pushes: { readonly endpoint: string; readonly topic: string | null; readonly urgency: string | null }[] = [];

beforeAll(async () => {
  const ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  const vapid = await generateVapidKeys();
  process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
  process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
  process.env.JOBS_SECRET = "test-jobs";
  const realFetch = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://push.test/")) return realFetch(input, init);
    const headers = new Headers(init?.headers);
    pushes.push({ endpoint: url, topic: headers.get("topic"), urgency: headers.get("urgency") });
    return new Response(null, { status: url.endsWith("/gone") ? 410 : 201 });
  });
  app = await startApp({ analytics: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")) });
  await addUsers(app.db, { id: "owner", email: "owner@shop.test", name: "Mei" }, { id: "vera", email: "vera@shop.test", name: "Vera" });
  orgId = (await app.as("owner").call("createOrg", { name: "Shop Co" })).id;
  siteId = (await app.as("owner", orgId).call("createSite", { name: "森森選物", domain: "shop.example.com" })).id;
  await app.as("owner", orgId).call("inviteMember", { email: "vera@shop.test", role: "viewer" });
  await app.as("vera").call("acceptInvitation", { token: /\/invite\/(\w+)/.exec(app.mail.at(-1)!.text)![1]! });
  await app.settled();
  const [row] = await app.db.select({ chId: sites.chId }).from(sites).where(eq(sites.id, siteId));
  chId = row!.chId;
}, 60_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  await app?.close();
});

beforeEach(() => {
  pushes.length = 0;
});

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

async function nudge(): Promise<Response> {
  const response = await app.fetch(
    new Request("http://app.test/_parlor/tallyo/jobs/fresh", {
      method: "POST",
      headers: { authorization: "Bearer test-jobs", "content-type": "application/json" },
      body: JSON.stringify({ sites: [chId] }),
    }),
  );
  await app.settled();
  return response;
}

async function subscribe(user: string, endpoint: string): Promise<void> {
  const keys = await generateVapidKeys();
  await app.as(user).call("addPushSubscription", { endpoint, p256dh: keys.publicKey, auth: base64url(crypto.getRandomValues(new Uint8Array(16))), device: "iPhone" });
  await app.settled();
}

const titles = async (user: string) => (await app.as(user).call("listNotifications", {})).items.map((item) => `${item.title} | ${item.body}`);

test("only owners hear that a member joined, and never the member who joined", async () => {
  expect(await titles("owner")).toEqual(["新成員加入 | Vera接受邀請，成為檢視者"]);
  expect(await titles("vera")).toEqual([]);
});

test("a phone that turns notifications on gets a confirmation right away", async () => {
  await subscribe("owner", "https://push.test/owner-phone");
  await subscribe("vera", "https://push.test/vera-phone");
  expect(pushes.map((push) => push.endpoint)).toEqual(["https://push.test/owner-phone", "https://push.test/vera-phone"]);
  const settings = await app.as("owner").call("getNotificationSettings", { endpoint: "https://push.test/owner-phone" });
  expect(settings.devices).toHaveLength(1);
  expect(settings.thisDevice).toBe(settings.devices[0]!.id);
  expect(fromBase64url(settings.pushKey!)).toHaveLength(65);
});

test("the site's first order, then more orders merged into one, each pushed once", async () => {
  const seed = new Seed(chId);
  seed.visit({ who: "a", at: minutesAgo(3), channel: "Organic Social", referrer: "instagram.com", events: [{ path: "/" }, { name: "purchase", revenue: { orderId: "o1", amount: 1280, currency: "TWD" } }] });
  await seed.write(pipeline);
  expect((await nudge()).status).toBe(202);
  expect(await titles("owner")).toContain("第一張訂單 | NT$1,280 · 來自 Instagram");

  const more = new Seed(chId);
  more.visit({ who: "b", at: minutesAgo(2), channel: "Organic Social", referrer: "instagram.com", events: [{ path: "/" }, { name: "purchase", revenue: { orderId: "o2", amount: 890, currency: "TWD" } }] });
  more.visit({ who: "c", at: minutesAgo(2), channel: "Organic Social", referrer: "instagram.com", events: [{ path: "/" }, { name: "purchase", revenue: { orderId: "o3", amount: 1950, currency: "TWD" } }] });
  await more.write(pipeline);
  pushes.length = 0;
  await nudge();
  expect(await titles("owner")).toContain("新訂單 ×2 | 共 NT$2,840 · 最新一筆來自 Instagram");
  expect(pushes.filter((push) => push.endpoint.endsWith("owner-phone"))).toHaveLength(1);

  await nudge();
  expect((await titles("owner")).filter((title) => title.startsWith("新訂單"))).toHaveLength(1);
});

test("a person who turned orders off hears none, and the bell's dot goes out once read", async () => {
  await app.as("vera").call("setNotificationKind", { kind: "order", on: false });
  await app.as("vera").call("markNotificationsRead", {});
  const before = await titles("vera");
  const seed = new Seed(chId);
  seed.visit({ who: "d", at: minutesAgo(1), channel: "Organic Social", referrer: "instagram.com", events: [{ path: "/" }, { name: "purchase", revenue: { orderId: "o4", amount: 500, currency: "TWD" } }] });
  await seed.write(pipeline);
  await nudge();
  expect(await titles("vera")).toEqual(before);
  expect(await titles("owner")).toContain("新訂單 ×3 | 共 NT$3,340 · 最新一筆來自 Instagram");
  expect(await app.as("vera").call("hasUnreadNotifications", {})).toEqual({ unread: false });
  expect(await app.as("owner").call("hasUnreadNotifications", {})).toEqual({ unread: true });
  await app.as("owner").call("markNotificationsRead", {});
  expect(await app.as("owner").call("hasUnreadNotifications", {})).toEqual({ unread: false });
});

test("a goal reached reads as the goal's name, with where the visitor came from", async () => {
  await app.as("owner", orgId).call("createGoal", { siteId, name: "加入會員", match: { kind: "event", event: "signup" } });
  const seed = new Seed(chId);
  seed.visit({ who: "e", at: minutesAgo(1), channel: "Organic Search", referrer: "google.com", events: [{ path: "/" }, { name: "signup" }] });
  await seed.write(pipeline);
  await nudge();
  expect((await titles("vera"))[0]).toBe("加入會員 | 有人完成 · 來自 Google");
});

test("a merged notification pushes its total once more when its window closes, quietly", async () => {
  pushes.length = 0;
  const deps = notificationDeps(app.db);
  const later = new Date(Date.now() + 2 * 3600_000);
  expect(await flushClosed({ ...deps, now: () => later })).toBeGreaterThan(0);
  expect(pushes.length).toBeGreaterThan(0);
  expect(pushes.every((push) => push.urgency === "normal")).toBe(true);
  expect(await flushClosed({ ...deps, now: () => later })).toBe(0);
});

test("a subscription the push service dropped is forgotten", async () => {
  await subscribe("owner", "https://push.test/gone");
  const settings = await app.as("owner").call("getNotificationSettings", {});
  expect(settings.devices.map((device) => device.device)).toEqual(["iPhone"]);
});

test("an order from a visitor who first came days ago through an ad reads as a returning customer", async () => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const seed = new Seed(chId);
  seed.visit({ who: "g", at: daysAgo(30), channel: "Paid Social", referrer: "facebook.com", events: [{ path: "/" }, { name: "purchase", revenue: { orderId: "o0", amount: 990, currency: "TWD" } }] });
  seed.visit({ who: "f", at: daysAgo(23), channel: "Paid Social", referrer: "facebook.com", events: [{ path: "/" }] });
  await seed.write(pipeline);
  const back = new Seed(chId);
  back.visit({ who: "f", at: minutesAgo(1), events: [{ path: "/" }, { name: "purchase", revenue: { orderId: "o5", amount: 2400, currency: "TWD" } }] });
  await back.write(pipeline);
  await nudge();
  expect(await titles("owner")).toContain("回頭客成交 | 23 天前從 Facebook 來的訪客回來下單 NT$2,400");
});

test("many more people than usual at this hour is a surge, with where most came from", async () => {
  const seed = new Seed(chId);
  for (let i = 0; i < 24; i++) {
    seed.visit({ who: `s${i}`, at: minutesAgo(2), ...(i < 20 ? { channel: "Organic Social" as const, referrer: "ptt.cc" } : {}), events: [{ path: "/" }] });
  }
  await seed.write(pipeline);
  await nudge();
  await minute(notificationDeps(app.db));
  expect(await titles("owner")).toContainEqual(expect.stringMatching(/^流量暴衝 \| \d+ 人在線，平常的 10 倍以上 · 多數來自 PTT$/));
});

test("an org locked for not paying hears nothing, and paying again does not replay what happened meanwhile", async () => {
  const scope = `org:${orgId}`;
  const count = async () => (await titles("owner")).length;
  await app.db.update(billingAccounts).set({ status: "past_due", unpaidSince: new Date(Date.now() - 10 * 86_400_000) }).where(eq(billingAccounts.scope, scope));
  const before = await count();
  const during = new Seed(chId);
  during.visit({ who: "locked", at: minutesAgo(1), channel: "Organic Social", referrer: "instagram.com", events: [{ path: "/" }, { name: "purchase", revenue: { orderId: "o-locked", amount: 700, currency: "TWD" } }] });
  await during.write(pipeline);
  await nudge();
  expect(await count()).toBe(before);

  await app.db.update(billingAccounts).set({ status: "active", unpaidSince: null }).where(eq(billingAccounts.scope, scope));
  await nudge();
  expect(await count()).toBe(before);
  const after = new Seed(chId);
  after.visit({ who: "paid", at: minutesAgo(1), channel: "Organic Search", referrer: "google.com", events: [{ path: "/" }, { name: "purchase", revenue: { orderId: "o-paid", amount: 300, currency: "TWD" } }] });
  await after.write(pipeline);
  await nudge();
  expect(await titles("owner")).toContainEqual(expect.stringContaining("NT$300"));
});

test("the bell lists news from every org a person is in, and none from one they left", async () => {
  await app.db.update(notifications).set({ readAt: null }).where(eq(notifications.userId, "vera"));
  await app.as("owner", orgId).call("removeMember", { userId: "vera" });
  expect(await titles("vera")).toEqual([]);
  resetDetection();
});
