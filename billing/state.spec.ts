import { describe, expect, test } from "vitest";

import type { OrgId } from "../tenancy/index.js";
import { PLANS } from "./plans.js";
import { parseSubscription, verifyWebhook } from "./polar.js";
import { type BillingAccount, decide, deletesAt, deletionDue, freeMonthDue, freeTerms, graceEndsAt, isLocked, lockNoticeDue, noticeSent, trialReminderDue, unpaidSince } from "./state.js";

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
  unpaidSince: null,
  ...overrides,
});

describe("decide (D3, D44)", () => {
  test("a plan under its limit collects; at the limit it stops for over_quota", () => {
    expect(decide(account(), PLANS.starter.monthlyEvents - 1)).toEqual({ collecting: true, stopReason: null });
    expect(decide(account(), PLANS.starter.monthlyEvents)).toEqual({ collecting: false, stopReason: "over_quota" });
  });
  test("the trial and Free stop at their own limits; past_due keeps collecting while Polar retries", () => {
    expect(decide(account({ status: "trialing", planId: "trial" }), PLANS.trial.monthlyEvents)).toEqual({ collecting: false, stopReason: "over_quota" });
    expect(decide(account({ status: "free", planId: "free" }), PLANS.free.monthlyEvents - 1)).toEqual({ collecting: true, stopReason: null });
    expect(decide(account({ status: "free", planId: "free" }), PLANS.free.monthlyEvents)).toEqual({ collecting: false, stopReason: "over_quota" });
    expect(decide(account({ status: "past_due" }), 0)).toEqual({ collecting: true, stopReason: null });
  });
});

const at = (iso: string) => new Date(iso);

describe("the Free plan's months", () => {
  test("a trial moves to Free at its end, not before", () => {
    const trial = account({ status: "trialing", planId: "trial", trialEndsAt: at("2026-11-10T00:00:00Z") });
    expect(freeMonthDue(trial, at("2026-11-09T23:59:59Z"))).toBeNull();
    expect(freeMonthDue(trial, NOW)).toEqual(NOW);
  });
  test("a free month is followed by the next, and a long gap lands in the month that holds now", () => {
    const free = account({ ...freeTerms(at("2026-10-10T00:00:00Z")) });
    expect(free.periodEnd).toEqual(NOW);
    expect(freeMonthDue(free, at("2026-11-09T23:59:59Z"))).toBeNull();
    expect(freeMonthDue(free, NOW)).toEqual(NOW);
    expect(freeMonthDue(free, at("2027-02-15T00:00:00Z"))).toEqual(at("2027-02-10T00:00:00Z"));
  });
  test("a month from a day the next month lacks ends on its last day", () => {
    expect(freeTerms(at("2027-01-31T08:00:00Z")).periodEnd).toEqual(at("2027-02-28T08:00:00Z"));
  });
  test("a subscription never moves by itself: Polar says when it ends", () => {
    expect(freeMonthDue(account(), at("2027-01-01T00:00:00Z"))).toBeNull();
    expect(freeMonthDue(account({ status: "past_due" }), at("2027-01-01T00:00:00Z"))).toBeNull();
  });
  test("Free is paid for: it never locks", () => {
    const free = account({ ...freeTerms(at("2026-10-10T00:00:00Z")) });
    expect(graceEndsAt(free)).toBeNull();
    expect(isLocked(free, at("2027-06-01T00:00:00Z"))).toBe(false);
  });
});

describe("the trial reminder", () => {
  test("is due in the trial's last three days, and not before, after or once it is paid for", () => {
    const trial = (ends: string) => account({ status: "trialing", planId: "trial", trialEndsAt: at(ends) });
    expect(trialReminderDue(trial("2026-11-13T00:00:01Z"), NOW)).toBeNull();
    expect(trialReminderDue(trial("2026-11-13T00:00:00Z"), NOW)).toEqual(at("2026-11-13T00:00:00Z"));
    expect(trialReminderDue(trial("2026-11-10T00:00:01Z"), NOW)).toEqual(at("2026-11-10T00:00:01Z"));
    expect(trialReminderDue(trial("2026-11-10T00:00:00Z"), NOW)).toBeNull();
    expect(trialReminderDue({ ...trial("2026-11-12T00:00:00Z"), status: "active" }, NOW)).toBeNull();
  });
});

describe("the unpaid grace period", () => {
  test("a paying org, also one over its plan's limit, never locks", () => {
    expect(graceEndsAt(account())).toBeNull();
    expect(isLocked(account({ collecting: false, stopReason: "over_quota" }), NOW)).toBe(false);
  });
  test("a trial is never unpaid, even past its end: it moves to Free", () => {
    const trial = account({ status: "trialing", planId: "trial", trialEndsAt: at("2026-11-03T00:00:00Z") });
    expect(unpaidSince(trial)).toBeNull();
    expect(isLocked(trial, NOW)).toBe(false);
  });
  test("a failed renewal counts from when it happened", () => {
    expect(graceEndsAt(account({ status: "past_due", unpaidSince: at("2026-11-02T00:00:00Z") }))).toEqual(at("2026-11-09T00:00:00Z"));
    expect(isLocked(account({ status: "past_due", unpaidSince: at("2026-11-02T00:00:00Z") }), NOW)).toBe(true);
    expect(graceEndsAt(account({ status: "past_due" }))).toEqual(at("2026-12-08T00:00:00Z"));
  });
  test("owners are warned in the last two days, then told it locked", () => {
    const pastDue = (since: string) => account({ status: "past_due", unpaidSince: at(since) });
    expect(lockNoticeDue(pastDue("2026-11-06T00:00:00Z"), NOW)).toBeNull();
    expect(lockNoticeDue(pastDue("2026-11-05T00:00:00Z"), NOW)).toEqual({ graceEndsAt: at("2026-11-12T00:00:00Z"), notice: "warning" });
    expect(lockNoticeDue(pastDue("2026-11-03T00:00:00Z"), NOW)).toEqual({ graceEndsAt: NOW, notice: "locked" });
  });
});

describe("deleting an org unpaid for 90 days", () => {
  const since = at("2026-08-12T00:00:00Z");
  const canceled = account({ status: "past_due", unpaidSince: since });
  const graceEnd = at("2026-08-19T00:00:00Z");
  const scheduled = at("2026-11-10T00:00:00Z");
  const untold = { lockNoticeFor: graceEnd, lockNotice: "locked" as const, lockNoticeAt: at("2026-08-19T00:01:00Z") };
  const toldAt = (when: Date) => ({ lockNoticeFor: graceEnd, lockNotice: "deleting" as const, lockNoticeAt: when });

  test("owners are told seven days before the deletion", () => {
    expect(lockNoticeDue(canceled, at("2026-11-02T23:59:59Z"))).toEqual({ graceEndsAt: graceEnd, notice: "locked" });
    expect(lockNoticeDue(canceled, at("2026-11-03T00:00:00Z"))).toEqual({ graceEndsAt: graceEnd, notice: "deleting" });
  });

  test("a later notice counts as sent for an earlier one, only for the same grace period", () => {
    expect(noticeSent(toldAt(NOW), { graceEndsAt: graceEnd, notice: "locked" })).toBe(true);
    expect(noticeSent(untold, { graceEndsAt: graceEnd, notice: "deleting" })).toBe(false);
    expect(noticeSent(toldAt(NOW), { graceEndsAt: at("2026-12-01T00:00:00Z"), notice: "warning" })).toBe(false);
  });

  test("the deletion comes 90 days after the org stopped paying, once its owners were told", () => {
    const told = { ...canceled, ...toldAt(at("2026-11-03T00:00:00Z")) };
    expect(deletesAt(told, NOW)).toEqual(scheduled);
    expect(deletionDue(told, at("2026-11-09T23:59:59Z"))).toBe(false);
    expect(deletionDue(told, scheduled)).toBe(true);
    expect(deletionDue({ ...canceled, ...untold }, at("2026-12-01T00:00:00Z"))).toBe(false);
  });

  test("an org past 90 days whose owners were never told gets a full week from the notice", () => {
    const late = at("2027-01-01T00:00:00Z");
    expect(deletesAt({ ...canceled, ...untold }, late)).toEqual(at("2027-01-08T00:00:00Z"));
    const told = { ...canceled, ...toldAt(late) };
    expect(deletionDue(told, at("2027-01-07T23:59:59Z"))).toBe(false);
    expect(deletionDue(told, at("2027-01-08T00:00:00Z"))).toBe(true);
  });

  test("a paying org is never deleted", () => {
    expect(deletesAt({ ...account(), ...toldAt(NOW) }, NOW)).toBeNull();
    expect(deletionDue({ ...account(), ...toldAt(at("2026-01-01T00:00:00Z")) }, NOW)).toBe(false);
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
  currency: "usd",
  customer: { id: "cus_1", external_id: "org_abcdef12" },
};

const ORDER = {
  id: "0190f1c2-0000-7000-8000-00000000a001",
  net_amount: 99000,
  currency: "twd",
  billing_reason: "subscription_create",
  product_id: "prod_growth",
  created_at: "2026-11-01T00:00:00Z",
  modified_at: "2026-11-01T00:00:03Z",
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
      currency: "USD",
      status: "active",
      periodStart: new Date("2026-11-01T00:00:00Z"),
      periodEnd: new Date("2026-12-01T00:00:00Z"),
      cancelAtPeriodEnd: false,
      version: Date.parse("2026-11-01T00:00:05Z"),
    });
    expect(parseSubscription({ ...SUBSCRIPTION, status: "canceled", cancel_at_period_end: true })).toMatchObject({ status: "active", cancelAtPeriodEnd: true });
    expect(parseSubscription({ ...SUBSCRIPTION, status: "canceled", ended_at: "2026-11-20T00:00:00Z" })).toMatchObject({ status: "canceled", cancelAtPeriodEnd: false });
    expect(parseSubscription({ ...SUBSCRIPTION, status: "unpaid" })).toMatchObject({ status: "past_due" });
    expect(parseSubscription({ ...SUBSCRIPTION, currency: "twd" })).toMatchObject({ currency: "TWD" });
    expect(parseSubscription({ ...SUBSCRIPTION, currency: "eur" })).toMatchObject({ currency: null });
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
    expect(await verifyWebhook(await signed(JSON.stringify({ type: "order.paid", data: ORDER }), raw), secret, NOW)).toEqual({ id: "msg_1", kind: "ignored", type: "order.paid" });
    expect(await verifyWebhook(await signed(JSON.stringify({ type: "checkout.created", data: {} }), raw), secret, NOW)).toEqual({ id: "msg_1", kind: "ignored", type: "checkout.created" });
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
