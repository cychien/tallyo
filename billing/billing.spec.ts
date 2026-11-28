import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { createClickHouseHttp } from "../clickhouse/index.js";
import { createTallyo } from "../sdk/server.js";
import { billingAccounts, sites } from "../schema/index.js";
import { Seed } from "../test/analytics-seed.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import { taipei } from "./mail.js";
import { PLANS } from "./plans.js";

/**
 * D2-D5, D37, D44 through the real server: the trial, a Polar subscription arriving by webhook, the
 * minute usage cycle stopping an org over its plan and telling its owners once, renewal resuming
 * it, cancel stopping it, and the edge config following every verdict. Polar itself is A13's drive
 * in its sandbox; here its webhooks are signed locally.
 */
const SECRET_BYTES = new TextEncoder().encode("webhook-secret-for-tests");
const WEBHOOK_SECRET = `whsec_${btoa(String.fromCharCode(...SECRET_BYTES))}`;

let ch: TestClickHouse;
let app: TestApp;
let orgId: string;
let publicKey: string;
let chId: number;
/** What the app sent to Tallyo's own analytics (self-tracking.ts). */
const selfTracked: { name: string; distinct_id: string; event_id?: string; properties?: Record<string, unknown>; revenue?: unknown }[] = [];

beforeAll(async () => {
  process.env.JOBS_SECRET = "jobs-secret";
  process.env.POLAR_WEBHOOK_SECRET = WEBHOOK_SECRET;
  process.env.POLAR_PRODUCT_STARTER = "prod_starter";
  ch = await testClickHouse();
  await createRoleUser(ch, "tallyo_control");
  app = await startApp({
    control: createClickHouseHttp(roleCredentials(ch, "tallyo_control")),
    selfTracking: createTallyo({
      key: `sk_pk_selftest_${"s".repeat(40)}`,
      fetch: async (_url, init) => {
        selfTracked.push(...(JSON.parse(String(init?.body)) as { events: (typeof selfTracked)[number][] }).events);
        return Response.json({ accepted: 1, rejected: [] }, { status: 202 });
      },
    }),
  });
  await addUsers(app.db, { id: "owner", email: "owner@shop.test" });
  orgId = (await app.as("owner").call("createOrg", { name: "Shop" })).id;
  const site = await app.as("owner", orgId).call("createSite", { name: "Shop", domain: "shop.test" });
  publicKey = site.publicKey;
  chId = (await app.db.select({ chId: sites.chId }).from(sites).where(eq(sites.id, site.id)))[0]!.chId;
}, 60_000);

afterAll(() => app?.close());

const minute = () => app.fetch(new Request("http://app.test/_parlor/tallyo/jobs/minute", { method: "POST", headers: { authorization: "Bearer jobs-secret" } }));
const collecting = () => JSON.parse(app.kv.get(`site:${publicKey}`)!).collecting as boolean;
const billingAnnounced = async () =>
  rowsOf<{ n: number }>(await app.db.execute(sql`select count(*)::int as n from sync_events where scope = ${`org:${orgId}`} and tags @> ${JSON.stringify([["billing_accounts"]])}::jsonb`))[0]!.n;

let delivery = 0;
async function webhook(type: string, data: Record<string, unknown>, id = `msg_${++delivery}`) {
  const body = JSON.stringify({ type, data });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const key = await crypto.subtle.importKey("raw", SECRET_BYTES, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)))));
  return app.fetch(
    new Request("http://app.test/webhooks/polar", {
      method: "POST",
      headers: { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${signature}` },
      body,
    }),
  );
}

const subscription = (overrides: Record<string, unknown>) => ({
  id: "sub_1",
  status: "active",
  current_period_start: "2026-11-01T00:00:00Z",
  current_period_end: "2026-12-01T00:00:00Z",
  cancel_at_period_end: false,
  ended_at: null,
  modified_at: "2026-11-01T00:00:10Z",
  created_at: "2026-11-01T00:00:00Z",
  product_id: "prod_starter",
  customer: { id: "cus_1", external_id: orgId },
  ...overrides,
});

describe("billing end to end", () => {
  test("a new org is on a collecting 14-day trial", async () => {
    expect(await app.as("owner", orgId).call("getBilling", {})).toMatchObject({ status: "trialing", plan: { id: "trial" }, collecting: true, stopReason: null });
    expect(collecting()).toBe(true);
  });

  test("owners are reminded once, with the full date, in the trial's last three days", async () => {
    const setTrialEnd = (at: Date) => app.db.update(billingAccounts).set({ trialEndsAt: at }).where(eq(billingAccounts.scope, `org:${orgId}`));
    const reminders = () => app.mail.filter((mail) => mail.subject === "Tallyo：Shop 的試用即將結束");
    await setTrialEnd(new Date(Date.now() + 4 * 86_400_000));
    await minute();
    expect(reminders()).toEqual([]);
    const ends = new Date(Date.now() + 2 * 86_400_000);
    await setTrialEnd(ends);
    await minute();
    await minute();
    expect(reminders().map((mail) => mail.to)).toEqual([["owner@shop.test"]]);
    expect(reminders()[0]!.text).toContain(`14 天試用將在 ${taipei(ends)} 結束`);
    expect(reminders()[0]!.text).toContain("Free 方案每月可收 10,000 個事件，最多 2 個網站、1 位成員，報表只能查看最近 6 個月的資料。");
    expect(taipei(new Date("2099-01-01T04:30:00Z"))).toBe("2099/1/1 12:30");
  });

  test("a trial that ended without a plan moves to Free at the next minute and keeps collecting, in a month from the trial's end", async () => {
    const ended = new Date(Date.now() - 1000);
    await app.db.update(billingAccounts).set({ trialEndsAt: ended }).where(eq(billingAccounts.scope, `org:${orgId}`));
    expect((await minute()).status).toBe(200);
    expect(collecting()).toBe(true);
    const billing = await app.as("owner", orgId).call("getBilling", {});
    expect(billing).toMatchObject({ status: "free", plan: { id: "free", monthlyEvents: 10_000 }, trialEndsAt: null, collecting: true, stopReason: null, period: { start: ended.toISOString() } });
    expect(billing.limits).toMatchObject({ sites: { max: 2 }, members: { max: 1 }, links: { max: 500 } });
    expect(Math.round((Date.parse(billing.period.end) - ended.getTime()) / 86_400_000)).toBeGreaterThanOrEqual(28);
    await minute();
    expect(app.mail.filter((mail) => mail.subject.includes("已暫停收集"))).toEqual([]);
  });

  test("a free month that ended is followed by the next, and usage starts over", async () => {
    const started = new Date(Date.now() - 40 * 86_400_000);
    const ended = new Date(started);
    ended.setUTCMonth(ended.getUTCMonth() + 1);
    await app.db
      .update(billingAccounts)
      .set({ periodStart: started, periodEnd: ended, usageEvents: 10_000, collecting: false, stopReason: "over_quota" })
      .where(eq(billingAccounts.scope, `org:${orgId}`));
    await minute();
    expect(await app.as("owner", orgId).call("getBilling", {})).toMatchObject({ status: "free", collecting: true, stopReason: null, period: { start: ended.toISOString() }, usage: { events: 0 } });
    expect(collecting()).toBe(true);
  });

  test("a subscription webhook resumes collection; a redelivery and an older snapshot change nothing; a bad signature is refused", async () => {
    expect((await webhook("subscription.active", subscription({}), "msg_active"))).toMatchObject({ status: 200 });
    expect(collecting()).toBe(true);
    expect(await app.as("owner", orgId).call("getBilling", {})).toMatchObject({ status: "active", plan: { id: "starter" }, collecting: true, period: { start: "2026-11-01T00:00:00.000Z" } });
    expect((await webhook("subscription.active", subscription({ status: "canceled", ended_at: "2026-11-02T00:00:00Z" }), "msg_active")).status).toBe(200);
    expect((await webhook("subscription.updated", subscription({ status: "canceled", ended_at: "2026-11-02T00:00:00Z", modified_at: "2026-11-01T00:00:01Z" }))).status).toBe(200);
    expect(await app.as("owner", orgId).call("getBilling", {})).toMatchObject({ status: "active" });
    const forged = await app.fetch(new Request("http://app.test/webhooks/polar", { method: "POST", headers: { "webhook-id": "x", "webhook-timestamp": String(Math.floor(Date.now() / 1000)), "webhook-signature": "v1,AAAA" }, body: "{}" }));
    expect(forged.status).toBe(401);
  });

  test("D3 over the plan's events this period stops collection at the next minute; renewal resumes it", async () => {
    const limit = PLANS.starter.monthlyEvents;
    (PLANS.starter as { monthlyEvents: number }).monthlyEvents = 3;
    try {
      const pipeline = await createRoleUser(ch, "tallyo_pipeline");
      const seed = new Seed(chId);
      seed.visit({ who: "v1", at: new Date().toISOString(), events: [{ path: "/" }, { path: "/a" }, { path: "/b" }, { path: "/c" }] });
      await seed.write(pipeline);
      await app.db.update(billingAccounts).set({ periodStart: new Date(Date.now() - 2 * 3_600_000) }).where(eq(billingAccounts.scope, `org:${orgId}`));
      const announcedBefore = await billingAnnounced();
      await minute();
      expect(await app.as("owner", orgId).call("getBilling", {})).toMatchObject({ collecting: false, stopReason: "over_quota", usage: { events: 4, bySite: [{ name: "Shop", events: 4 }] } });
      expect(collecting()).toBe(false);
      expect(await billingAnnounced()).toBe(announcedBefore + 1);
      await minute();
      expect(await billingAnnounced()).toBe(announcedBefore + 1);
      await webhook("subscription.updated", subscription({ current_period_start: new Date(Date.now() + 60_000).toISOString(), current_period_end: "2027-01-01T00:00:00Z", modified_at: new Date().toISOString() }));
      expect(await app.as("owner", orgId).call("getBilling", {})).toMatchObject({ collecting: true, usage: { events: 0, bySite: [{ name: "Shop", events: 0 }] } });
      expect(collecting()).toBe(true);
    } finally {
      (PLANS.starter as { monthlyEvents: number }).monthlyEvents = limit;
    }
  });

  test("D2 events received in the period's first partial hour but written after it closed still count", async () => {
    const limit = PLANS.starter.monthlyEvents;
    try {
      const pipeline = await createRoleUser(ch, "tallyo_pipeline");
      const hourStart = Math.floor(Date.now() / 3_600_000) * 3_600_000;
      await app.db.update(billingAccounts).set({ periodStart: new Date(hourStart - 30 * 60_000) }).where(eq(billingAccounts.scope, `org:${orgId}`));
      const inHead = (minutesBeforeHour: number, who: string) => {
        const seed = new Seed(chId);
        seed.visit({ who, at: new Date(hourStart - minutesBeforeHour * 60_000).toISOString(), events: [{ path: "/" }, { path: "/a" }] });
        return seed.write(pipeline);
      };
      await inHead(20, "early");
      await minute();
      const before = (await app.as("owner", orgId).call("getBilling", {})).usage.events;
      (PLANS.starter as { monthlyEvents: number }).monthlyEvents = before + 1;
      await inHead(10, "late");
      await minute();
      expect(await app.as("owner", orgId).call("getBilling", {})).toMatchObject({ collecting: false, stopReason: "over_quota", usage: { events: before + 2 } });
    } finally {
      (PLANS.starter as { monthlyEvents: number }).monthlyEvents = limit;
    }
  });

  test("getBilling splits the period's usage by site, a deleted site's events included", async () => {
    const pipeline = await createRoleUser(ch, "tallyo_pipeline");
    const owner = app.as("owner", orgId);
    const blog = await owner.call("createSite", { name: "Blog", domain: "blog.test" });
    const empty = await owner.call("createSite", { name: "Empty", domain: "empty.test" });
    const [blogRow] = await app.db.select({ chId: sites.chId }).from(sites).where(eq(sites.id, blog.id));
    const seed = new Seed(blogRow!.chId);
    seed.visit({ who: "reader", at: new Date().toISOString(), events: [{ path: "/" }, { path: "/post" }] });
    await seed.write(pipeline);
    await minute();
    const { usage } = await owner.call("getBilling", {});
    const shop = usage.bySite.find((site) => site.name === "Shop")!;
    expect(shop.events).toBeGreaterThan(2);
    expect(usage.bySite).toEqual([
      { siteId: shop.siteId, name: "Shop", domain: "shop.test", avatar: null, events: shop.events, deleted: false, archived: false },
      { siteId: blog.id, name: "Blog", domain: "blog.test", avatar: null, events: 2, deleted: false, archived: false },
      { siteId: empty.id, name: "Empty", domain: "empty.test", avatar: null, events: 0, deleted: false, archived: false },
    ]);
    expect(usage.events).toBe(shop.events + 2);

    await owner.call("deleteSite", { siteId: blog.id });
    await owner.call("deleteSite", { siteId: empty.id });
    await minute();
    expect((await owner.call("getBilling", {})).usage.bySite.map((site) => [site.name, site.events, site.deleted])).toEqual([
      ["Shop", shop.events, false],
      ["Blog", 2, true],
    ]);
  });

  test("a paid order changes no account and sends nothing of its own: the website's Polar connection records it", async () => {
    const order = {
      id: "0190f1c2-0000-7000-8000-00000000a001",
      net_amount: 99000,
      currency: "twd",
      billing_reason: "subscription_create",
      product_id: "prod_starter",
      created_at: new Date().toISOString(),
      modified_at: new Date().toISOString(),
      customer: { id: "cus_1", external_id: orgId },
    };
    const before = await app.as("owner", orgId).call("getBilling", {});
    const tracked = selfTracked.length;
    expect((await webhook("order.paid", order, "msg_paid")).status).toBe(200);
    await app.settled();
    expect(selfTracked).toHaveLength(tracked);
    expect(await app.as("owner", orgId).call("getBilling", {})).toEqual(before);
  });

  test("a revoked subscription moves the org to Free from that moment, and it keeps collecting", async () => {
    const revoked = new Date(Date.now() + 1000);
    await webhook("subscription.revoked", subscription({ status: "canceled", ended_at: new Date().toISOString(), modified_at: revoked.toISOString(), current_period_start: new Date(Date.now() + 60_000).toISOString() }));
    expect(await app.as("owner", orgId).call("getBilling", {})).toMatchObject({ status: "free", plan: { id: "free" }, collecting: true, stopReason: null, period: { start: revoked.toISOString() }, usage: { events: 0 } });
    expect(collecting()).toBe(true);
    expect(await app.as("owner", orgId).call("listSites", {})).toHaveLength(1);
  });
});

function rowsOf<Row>(result: unknown): Row[] {
  return Array.isArray(result) ? (result as Row[]) : ((result as { rows: Row[] }).rows ?? []);
}
