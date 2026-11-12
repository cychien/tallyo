import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { analyticsClickHouse } from "../analytics/index.js";
import { createClickHouseHttp } from "../clickhouse/index.js";
import { billingAccounts, sites } from "../schema/index.js";
import { Seed } from "../test/analytics-seed.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";

/**
 * The emails that ask an org to pay show what Tallyo recorded for it: visitors, a bar per day, the
 * top source and page. Through the minute job and a real ClickHouse; without one, they still go out.
 */
const DAY = 86_400_000;
let ch: TestClickHouse;
let app: TestApp;
let orgId: string;

beforeAll(async () => {
  process.env.JOBS_SECRET = "jobs-secret";
  ch = await testClickHouse();
  const pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  await createRoleUser(ch, "tallyo_control");
  app = await startApp({
    analytics: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")),
    control: createClickHouseHttp(roleCredentials(ch, "tallyo_control")),
  });
  await addUsers(app.db, { id: "owner", email: "owner@shop.test" });
  orgId = (await app.as("owner").call("createOrg", { name: "Shop" })).id;
  const site = await app.as("owner", orgId).call("createSite", { name: "Shop", domain: "shop.test" });
  const [row] = await app.db.select({ chId: sites.chId }).from(sites).where(eq(sites.id, site.id));
  const at = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString();
  const seed = new Seed(row!.chId);
  seed.visit({ who: "v1", at: at(3), channel: "Organic Search", referrer: "google.com", events: [{ path: "/products/tumbler" }] });
  seed.visit({ who: "v2", at: at(2), channel: "Organic Search", referrer: "google.com", events: [{ path: "/products/tumbler" }] });
  seed.visit({ who: "v3", at: at(2), events: [{ path: "/" }] });
  await seed.write(pipeline);
}, 60_000);

afterAll(() => app?.close());

const minute = () => app.fetch(new Request("http://app.test/_parlor/tallyo/jobs/minute", { method: "POST", headers: { authorization: "Bearer jobs-secret" } }));

describe("the value panel", () => {
  test("the trial reminder shows the trial's visitors, its top source and page, in both parts", async () => {
    await app.db.update(billingAccounts).set({ trialEndsAt: new Date(Date.now() + 2 * DAY) }).where(eq(billingAccounts.scope, `org:${orgId}`));
    await minute();
    const [mail] = app.mail.filter((sent) => sent.subject === "Tallyo：Shop 的試用即將結束");
    expect(mail!.text).toContain("Shop 的 14 天試用\n這段期間 Tallyo 為 Shop 記下了：\n3 位訪客 · ");
    expect(mail!.text).toContain("主要來源：google.com\n最多人看的頁面：/products/tumbler\n最多人的一天：");
    expect(mail!.html).toContain(">3</div>");
    expect(mail!.text.indexOf("3 位訪客")).toBeLessThan(mail!.text.indexOf("選擇方案："));
  });

  test("without an answer from ClickHouse the email goes out without the panel", async () => {
    const offline = await startApp({
      analytics: { run: async () => Promise.reject(new Error("ClickHouse is down")) },
      control: createClickHouseHttp(roleCredentials(ch, "tallyo_control")),
    });
    try {
      await addUsers(offline.db, { id: "owner", email: "owner@shop.test" });
      const org = (await offline.as("owner").call("createOrg", { name: "Shop" })).id;
      await offline.as("owner", org).call("createSite", { name: "Shop", domain: "shop.test" });
      await offline.db.update(billingAccounts).set({ trialEndsAt: new Date(Date.now() + 2 * DAY) }).where(eq(billingAccounts.scope, `org:${org}`));
      await offline.fetch(new Request("http://app.test/_parlor/tallyo/jobs/minute", { method: "POST", headers: { authorization: "Bearer jobs-secret" } }));
      const [mail] = offline.mail.filter((sent) => sent.subject === "Tallyo：Shop 的試用即將結束");
      expect(mail!.text).not.toContain("位訪客");
      expect(mail!.text).toContain("選擇方案：");
    } finally {
      await offline.close();
    }
  });
});
