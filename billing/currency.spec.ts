import { afterAll, beforeAll, expect, test } from "vitest";

import { createTallyo } from "../sdk/server.js";

import type { OrgId } from "../tenancy/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { applySubscription } from "./account.js";
import { currencyOf, priceLabel } from "./plans.js";
import type { PolarApi } from "./polar.js";
import type { SubscriptionSnapshot } from "./state.js";

/**
 * An org is billed in one currency, chosen by its creator's country: its plans are priced in it,
 * its checkout names it to Polar, and a subscription Polar charges in another currency moves it.
 */
let app: TestApp;
const checkouts: Parameters<PolarApi["createCheckout"]>[0][] = [];

const polar: PolarApi = {
  createCheckout: async (input) => {
    checkouts.push(input);
    return { url: "https://sandbox.polar.sh/checkout/c1" };
  },
  createPortalSession: async () => ({ url: "" }),
  activeSubscriptions: async () => [],
  revokeSubscription: async () => {},
};

beforeAll(async () => {
  process.env.POLAR_PRODUCT_GROWTH = "prod_growth";
  app = await startApp({ polar, selfTracking: createTallyo({ key: `sk_pk_selftest_${"s".repeat(40)}`, fetch: async () => Response.json({ accepted: 0, rejected: [] }, { status: 202 }) }) });
  await addUsers(app.db, { id: "owner", email: "owner@shop.test" });
}, 60_000);

afterAll(() => app?.close());

const prices = async (orgId: OrgId) => (await app.as("owner", orgId).call("listPlans", {})).map((plan) => priceLabel(plan.monthlyPrice, plan.currency));

test("Taiwan is quoted NT$; every other country, and a request that names none, US$", () => {
  const from = (country: string) => new Request("https://app.test", { headers: { "cf-ipcountry": country } });
  expect(currencyOf(from("TW"))).toBe("TWD");
  expect(currencyOf(from("US"))).toBe("USD");
  expect(currencyOf(from("JP"))).toBe("USD");
  expect(currencyOf(from("XX"))).toBe("USD");
  expect(currencyOf(new Request("https://app.test"))).toBe("USD");
  expect(currencyOf(undefined)).toBe("USD");
  expect(currencyOf(Object.assign(new Request("https://app.test"), { cf: { country: "TW" } }))).toBe("TWD");
});

test("an org created from Taiwan is priced and checked out in NT$, one created elsewhere in US$", async () => {
  const taiwan = (await app.as("owner", undefined, { "cf-ipcountry": "TW" }).call("createOrg", { name: "Taipei Shop" })).id;
  const abroad = (await app.as("owner", undefined, { "cf-ipcountry": "DE" }).call("createOrg", { name: "Berlin Shop" })).id;
  expect(await prices(taiwan)).toEqual(["NT$290", "NT$890", "NT$2,490"]);
  expect(await prices(abroad)).toEqual(["US$9", "US$29", "US$79"]);

  await app.as("owner", taiwan, { "cf-ipcountry": "DE" }).call("startCheckout", { planId: "growth" });
  await app.as("owner", abroad, { "cf-ipcountry": "TW" }).call("startCheckout", { planId: "growth" });
  expect(checkouts.map(({ orgId, currency }) => ({ orgId, currency }))).toEqual([
    { orgId: taiwan, currency: "TWD" },
    { orgId: abroad, currency: "USD" },
  ]);
});

test("a subscription Polar charges in another currency moves the org to it; one in a currency without prices leaves it", async () => {
  const orgId = (await app.as("owner").call("createOrg", { name: "Moved Shop" })).id;
  const snapshot = (currency: SubscriptionSnapshot["currency"], version: number): SubscriptionSnapshot => ({
    orgId,
    customerId: "cus_1",
    subscriptionId: "sub_1",
    planId: "growth",
    currency,
    status: "active",
    periodStart: new Date("2026-11-01T00:00:00Z"),
    periodEnd: new Date("2026-12-01T00:00:00Z"),
    cancelAtPeriodEnd: false,
    version,
  });
  expect(await prices(orgId)).toEqual(["US$9", "US$29", "US$79"]);
  await applySubscription(app.db, snapshot("TWD", 1));
  expect(await prices(orgId)).toEqual(["NT$290", "NT$890", "NT$2,490"]);
  await applySubscription(app.db, snapshot(null, 2));
  expect(await prices(orgId)).toEqual(["NT$290", "NT$890", "NT$2,490"]);
});

test("a checkout carries the buyer's visit on Tallyo's own site, so the website's Polar connection joins the order to it", async () => {
  const orgId = (await app.as("owner").call("createOrg", { name: "Visited Shop" })).id;
  const anonId = "0190f1c2-0000-7000-8000-0000000000a1";
  const sessionId = "0190f1c2-0000-7000-8000-0000000000b2";
  checkouts.length = 0;
  await app.as("owner", orgId, { cookie: `other=1; tly_pk_selftest=${anonId}.${sessionId}` }).call("startCheckout", { planId: "growth" });
  await app.as("owner", orgId).call("startCheckout", { planId: "growth" });
  expect(checkouts.map((checkout) => checkout.visitorRef)).toEqual([`${anonId}_${sessionId}`, undefined]);
});
