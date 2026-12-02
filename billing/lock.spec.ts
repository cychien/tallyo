import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { billingAccounts, orgs, sites } from "../schema/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";

/**
 * A trial or a subscription that ends moves the org to Free. An org whose renewal failed keeps its
 * reports for the grace period, then every site action is refused (UI, agent and API key alike)
 * while billing, members and settings stay open, so an owner can pay. Through the real server, with
 * Polar's webhooks signed locally.
 */
const SECRET_BYTES = new TextEncoder().encode("webhook-secret-for-lock-tests");
const DAY = 86_400_000;

let app: TestApp;
let orgId: string;
let siteId: string;

beforeAll(async () => {
  process.env.JOBS_SECRET = "jobs-secret";
  process.env.POLAR_WEBHOOK_SECRET = `whsec_${btoa(String.fromCharCode(...SECRET_BYTES))}`;
  process.env.POLAR_PRODUCT_STARTER = "prod_starter";
  app = await startApp();
  await addUsers(app.db, { id: "owner", email: "owner@shop.test" }, { id: "viewer", email: "viewer@shop.test" });
  orgId = (await app.as("owner").call("createOrg", { name: "Shop" })).id;
  siteId = (await app.as("owner", orgId).call("createSite", { name: "Shop", domain: "shop.test" })).id;
}, 60_000);

afterAll(() => app?.close());

const ago = (days: number) => new Date(Date.now() - days * DAY);
const setAccount = (values: Partial<typeof billingAccounts.$inferInsert>) => app.db.update(billingAccounts).set(values).where(eq(billingAccounts.scope, `org:${orgId}`));
const owner = () => app.as("owner", orgId);
const minute = () => app.fetch(new Request("http://app.test/_parlor/tallyo/jobs/minute", { method: "POST", headers: { authorization: "Bearer jobs-secret" } }));
const mailed = (part: string) => app.mail.filter((mail) => mail.subject.includes(part));

let delivery = 0;
async function webhook(data: Record<string, unknown>) {
  const id = `msg_lock_${++delivery}`;
  const body = JSON.stringify({ type: "subscription.updated", data });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const key = await crypto.subtle.importKey("raw", SECRET_BYTES, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)))));
  const response = await app.fetch(
    new Request("http://app.test/webhooks/polar", { method: "POST", headers: { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${signature}` }, body }),
  );
  expect(response.status).toBe(200);
}

const subscription = (status: string, modified: Date) => ({
  id: "sub_1",
  status,
  current_period_start: ago(20).toISOString(),
  current_period_end: new Date(Date.now() + 10 * DAY).toISOString(),
  cancel_at_period_end: false,
  ended_at: status === "canceled" ? modified.toISOString() : null,
  modified_at: modified.toISOString(),
  created_at: ago(20).toISOString(),
  product_id: "prod_starter",
  customer: { id: "cus_1", external_id: orgId },
});

describe("locking an unpaid org", () => {
  test("a trial that ended is not unpaid: it moves to Free within the minute, with its reports open", async () => {
    const ended = ago(1);
    await setAccount({ trialEndsAt: ended });
    expect(await owner().call("getBilling", {})).toMatchObject({ unpaidSince: null, graceEndsAt: null, locked: false });
    await minute();
    expect(await owner().call("getBilling", {})).toMatchObject({
      status: "free",
      plan: { id: "free", monthlyEvents: 10_000 },
      trialEndsAt: null,
      period: { start: ended.toISOString() },
      collecting: true,
      unpaidSince: null,
      locked: false,
    });
    expect(await owner().call("getSite", { siteId })).toMatchObject({ id: siteId });
  });

  test("a renewal that failed keeps its reports through the grace period", async () => {
    const failed = ago(2);
    await webhook(subscription("past_due", failed));
    expect(await owner().call("getBilling", {})).toMatchObject({
      status: "past_due",
      unpaidSince: failed.toISOString(),
      graceEndsAt: new Date(failed.getTime() + 7 * DAY).toISOString(),
      locked: false,
    });
    expect(await owner().call("getSite", { siteId })).toMatchObject({ id: siteId });
  });

  test("past it, every site action is refused for members, agents and keys; billing, members and settings stay open", async () => {
    await setAccount({ unpaidSince: ago(8) });
    const { secret } = await owner().call("createApiKey", { name: "Reports", role: "viewer" });
    const refused = { code: "forbidden", message: expect.stringContaining("reports are locked") };
    await expect(owner().call("getSite", { siteId })).rejects.toMatchObject(refused);
    await expect(owner().call("listGoals", { siteId })).rejects.toMatchObject(refused);
    await expect(app.inTurn("owner", `org:${orgId}`).call("listReports", { siteId })).rejects.toMatchObject(refused);
    await expect(app.withKey(secret).call("getSite", { siteId })).rejects.toMatchObject(refused);
    expect(await owner().call("getBilling", {})).toMatchObject({ locked: true });
    expect(await owner().call("listSites", {})).toHaveLength(1);
    expect(await owner().call("listMembers", {})).toHaveLength(1);
    expect(await owner().call("updateOrg", { name: "Shop Co" })).toMatchObject({ name: "Shop Co" });
  });

  test("owners are warned two days before the lock and told when it locks, once each", async () => {
    await setAccount({ unpaidSince: ago(6), lockNoticeFor: null, lockNotice: null });
    await minute();
    await minute();
    expect(mailed("將在").map((mail) => mail.to)).toEqual([["owner@shop.test"]]);
    await setAccount({ unpaidSince: ago(7.5) });
    await minute();
    await minute();
    expect(mailed("的報表已暫停使用").map((mail) => mail.to)).toEqual([["owner@shop.test"]]);
    expect(mailed("的報表已暫停使用")[0]!.text).toContain("更新付款方式後立刻恢復");
  });

  test("subscribing unlocks at once", async () => {
    await webhook(subscription("active", ago(1.5)));
    expect(await owner().call("getBilling", {})).toMatchObject({ status: "active", plan: { id: "starter" }, unpaidSince: null, graceEndsAt: null, locked: false });
    expect(await owner().call("getSite", { siteId })).toMatchObject({ id: siteId });
  });

  test("a failed renewal counts from the first failure through Polar's retries; when Polar gives up the org moves to Free, and subscribing again is active at once", async () => {
    const failed = ago(1);
    await webhook(subscription("past_due", failed));
    await webhook(subscription("past_due", ago(0.5)));
    expect(await owner().call("getBilling", {})).toMatchObject({ status: "past_due", unpaidSince: failed.toISOString(), locked: false });
    const gaveUp = new Date();
    await webhook(subscription("canceled", gaveUp));
    expect(await owner().call("getBilling", {})).toMatchObject({ status: "free", plan: { id: "free" }, period: { start: gaveUp.toISOString() }, unpaidSince: null, locked: false, collecting: true });
    await webhook(subscription("active", new Date(Date.now() + 1000)));
    expect(await owner().call("getBilling", {})).toMatchObject({ status: "active", unpaidSince: null, locked: false });
  });

  test("a renewal that failed more than the grace period ago is locked while Polar still retries", async () => {
    await webhook(subscription("past_due", new Date(Date.now() + 2000)));
    await setAccount({ unpaidSince: ago(8) });
    await expect(owner().call("getSite", { siteId })).rejects.toMatchObject({ code: "forbidden", message: expect.stringContaining("its last payment failed") });
    await minute();
    expect(mailed("的報表已暫停使用").at(-1)!.text).toContain("更新付款方式後立刻恢復");
  });

  test("an org whose owners were never told it would be deleted gets a week's notice first, however long it has been unpaid", async () => {
    await setAccount({ status: "past_due", unpaidSince: ago(200), lockNoticeFor: null, lockNotice: null, lockNoticeAt: null });
    await minute();
    await minute();
    expect(mailed("刪除").map((mail) => mail.subject)).toEqual([expect.stringMatching(/^Tallyo：Shop Co 將在 .+ 刪除$/)]);
    expect(await owner().call("getBilling", {})).toMatchObject({ deletesAt: expect.any(String) });
    expect(Date.parse((await owner().call("getBilling", {})).deletesAt!)).toBeGreaterThan(Date.now() + 6.9 * DAY);
    expect(await app.db.select().from(orgs).where(eq(orgs.id, orgId))).toHaveLength(1);
  });

  test("90 days unpaid and a week after the notice, the org is deleted (softly: its sites and data are kept) and the owners told", async () => {
    const unpaidSince = ago(91);
    await setAccount({ status: "past_due", unpaidSince, lockNoticeFor: new Date(unpaidSince.getTime() + 7 * DAY), lockNotice: "deleting", lockNoticeAt: ago(8) });
    const response = await minute();
    expect(await response.json()).toMatchObject({ deletedOrgs: 1 });
    expect((await app.db.select().from(orgs).where(eq(orgs.id, orgId)))[0]?.deletedAt).toBeInstanceOf(Date);
    expect((await app.db.select().from(sites).where(eq(sites.id, siteId)))[0]?.deletedAt).toBeInstanceOf(Date);
    expect(await app.as("owner").call("listMyOrgs", {})).toEqual([]);
    expect(mailed("已刪除").map((mail) => mail.to)).toEqual([["owner@shop.test"]]);
  });
});
