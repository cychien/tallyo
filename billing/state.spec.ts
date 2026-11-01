import { describe, expect, test } from "vitest";

import type { OrgId } from "../tenancy/index.js";
import { parseSubscription, verifyWebhook } from "./polar.js";
import { type BillingAccount, decide } from "./state.js";

const NOW = new Date("2026-11-10T00:00:00Z");
const account = (overrides: Partial<BillingAccount> = {}): BillingAccount => ({
  orgId: "org_abcdef12" as OrgId,
  status: "active",
  planId: "starter",
  trialEndsAt: null,
  periodStart: new Date("2026-11-01T00:00:00Z"),
  periodEnd: new Date("2026-12-01T00:00:00Z"),
  cancelAtPeriodEnd: false,
  collecting: true,
  stopReason: null,
  stopNotifiedFor: null,
  ...overrides,
});

describe("decide (D3, D4, D44)", () => {
  test("an active plan under its limit collects; at the limit it stops for over_quota", () => {
    expect(decide(account(), 99_999, NOW)).toEqual({ collecting: true, stopReason: null });
    expect(decide(account(), 100_000, NOW)).toEqual({ collecting: false, stopReason: "over_quota" });
  });
  test("the trial stops the moment it ends, and over its own limit before that", () => {
    const trial = account({ status: "trialing", planId: "trial", trialEndsAt: new Date("2026-11-10T00:00:00Z") });
    expect(decide(trial, 10, new Date("2026-11-09T23:59:59Z"))).toEqual({ collecting: true, stopReason: null });
    expect(decide(trial, 10, NOW)).toEqual({ collecting: false, stopReason: "trial_ended" });
    expect(decide({ ...trial, trialEndsAt: new Date("2026-12-01T00:00:00Z") }, 100_000, NOW)).toEqual({ collecting: false, stopReason: "over_quota" });
  });
  test("canceled stops; past_due keeps collecting while Polar retries", () => {
    expect(decide(account({ status: "canceled" }), 0, NOW)).toEqual({ collecting: false, stopReason: "no_plan" });
    expect(decide(account({ status: "past_due" }), 0, NOW)).toEqual({ collecting: true, stopReason: null });
  });
});

const SUBSCRIPTION = {
  id: "sub_1",
  status: "active",
  current_period_start: "2026-11-01T00:00:00Z",
  current_period_end: "2026-12-01T00:00:00Z",
  cancel_at_period_end: false,
  ended_at: null,
  modified_at: "2026-11-01T00:00:05Z",
  created_at: "2026-11-01T00:00:00Z",
  product_id: "prod_growth",
  customer: { id: "cus_1", external_id: "org_abcdef12" },
};

describe("Polar subscriptions and webhooks", () => {
  process.env.POLAR_PRODUCT_GROWTH = "prod_growth";

  test("a subscription maps to a snapshot; a scheduled cancel stays active until it ends", () => {
    expect(parseSubscription(SUBSCRIPTION)).toEqual({
      orgId: "org_abcdef12",
      customerId: "cus_1",
      subscriptionId: "sub_1",
      planId: "growth",
      status: "active",
      periodStart: new Date("2026-11-01T00:00:00Z"),
      periodEnd: new Date("2026-12-01T00:00:00Z"),
      cancelAtPeriodEnd: false,
      version: Date.parse("2026-11-01T00:00:05Z"),
    });
    expect(parseSubscription({ ...SUBSCRIPTION, status: "canceled", cancel_at_period_end: true })).toMatchObject({ status: "active", cancelAtPeriodEnd: true });
    expect(parseSubscription({ ...SUBSCRIPTION, status: "canceled", ended_at: "2026-11-20T00:00:00Z" })).toMatchObject({ status: "canceled", cancelAtPeriodEnd: false });
    expect(parseSubscription({ ...SUBSCRIPTION, status: "unpaid" })).toMatchObject({ status: "past_due" });
  });

  async function signed(body: string, key: Uint8Array<ArrayBuffer>, at = NOW) {
    const id = "msg_1";
    const timestamp = String(Math.floor(at.getTime() / 1000));
    const hmac = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signature = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", hmac, new TextEncoder().encode(`${id}.${timestamp}.${body}`)))));
    return new Request("https://app.test/webhooks/polar", {
      method: "POST",
      headers: { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${signature}` },
      body,
    });
  }

  test("both secret formats verify: Standard Webhooks (base64 key) and Polar's older UTF-8 key", async () => {
    const raw = crypto.getRandomValues(new Uint8Array(24));
    const secret = `whsec_${btoa(String.fromCharCode(...raw))}`;
    const body = JSON.stringify({ type: "subscription.active", data: SUBSCRIPTION });
    expect(await verifyWebhook(await signed(body, raw), secret, NOW)).toMatchObject({ id: "msg_1", kind: "subscription", subscription: { planId: "growth" } });
    expect(await verifyWebhook(await signed(body, new TextEncoder().encode(secret)), secret, NOW)).toMatchObject({ kind: "subscription" });
    expect(await verifyWebhook(await signed(JSON.stringify({ type: "order.paid", data: {} }), raw), secret, NOW)).toEqual({ id: "msg_1", kind: "ignored", type: "order.paid" });
  });

  test("a wrong key, a tampered body or a stale timestamp is refused", async () => {
    const secret = `whsec_${btoa("k".repeat(24))}`;
    const body = JSON.stringify({ type: "subscription.active", data: SUBSCRIPTION });
    await expect(verifyWebhook(await signed(body, new TextEncoder().encode("wrong")), secret, NOW)).rejects.toThrow("Bad webhook signature");
    const request = await signed(body, Uint8Array.from(atob(secret.slice(6)), (c) => c.charCodeAt(0)));
    const tampered = new Request(request.url, { method: "POST", headers: request.headers, body: body.replace("growth", "scale") });
    await expect(verifyWebhook(tampered, secret, NOW)).rejects.toThrow("Bad webhook signature");
    await expect(verifyWebhook(await signed(body, new TextEncoder().encode(secret), new Date(NOW.getTime() - 600_000)), secret, NOW)).rejects.toThrow("too far off");
  });
});
