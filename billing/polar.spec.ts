import { describe, expect, test } from "vitest";

import type { OrgId } from "../tenancy/index.js";
import { polarApi } from "./polar.js";

const REJECTED_EMAIL = JSON.stringify({
  error: "RequestValidationError",
  detail: [{ type: "value_error", loc: ["body", "CheckoutProductsCreate", "customer_email"], msg: "a@nomail.test is not a valid email address" }],
});

function recorder(answers: Response[]) {
  const bodies: unknown[] = [];
  const fetch = (async (_url: string, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return answers.shift()!;
  }) as typeof globalThis.fetch;
  return { bodies, api: polarApi({ accessToken: "polar_oat_test", server: "sandbox", fetch }) };
}

const input = { productId: "prod-1", orgId: "org_abcdef12" as OrgId, currency: "USD" as const, customerEmail: "a@nomail.test", successUrl: "https://app.test/billing" };

describe("polarApi.createCheckout", () => {
  test("names the currency and prefills the customer's email, and opens the checkout without the email when Polar refuses the address", async () => {
    const { api, bodies } = recorder([new Response(REJECTED_EMAIL, { status: 422 }), Response.json({ url: "https://sandbox.polar.sh/checkout/c1" })]);
    expect(await api.createCheckout(input)).toEqual({ url: "https://sandbox.polar.sh/checkout/c1" });
    expect(bodies).toEqual([
      { products: ["prod-1"], currency: "usd", external_customer_id: "org_abcdef12", success_url: "https://app.test/billing", customer_email: "a@nomail.test" },
      { products: ["prod-1"], currency: "usd", external_customer_id: "org_abcdef12", success_url: "https://app.test/billing" },
    ]);
  });

  test("any other refusal reaches the caller", async () => {
    const { api, bodies } = recorder([new Response(JSON.stringify({ detail: [{ loc: ["body", "products"], msg: "unknown product" }] }), { status: 422 })]);
    await expect(api.createCheckout(input)).rejects.toMatchObject({ name: "PolarError", status: 422 });
    expect(bodies).toHaveLength(1);
  });
});

describe("polarApi subscriptions", () => {
  function answering(answer: Response) {
    const calls: { url: string; method: string | undefined; body: unknown }[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method, body: init?.body });
      return answer;
    }) as typeof globalThis.fetch;
    return { calls, api: polarApi({ accessToken: "polar_oat_test", server: "sandbox", fetch }) };
  }

  test("lists the org's subscriptions that have not ended by its external customer id", async () => {
    const { api, calls } = answering(Response.json({ items: [{ id: "sub_1" }, { id: "sub_2" }], pagination: { total_count: 2, max_page: 1 } }));
    expect(await api.activeSubscriptions("org_abcdef12" as OrgId)).toEqual(["sub_1", "sub_2"]);
    expect(calls).toEqual([{ url: "https://sandbox-api.polar.sh/v1/subscriptions/?external_customer_id=org_abcdef12&active=true&limit=100", method: "GET", body: undefined }]);
  });

  test("revokes the subscription now, with no body", async () => {
    const { api, calls } = answering(Response.json({ id: "sub_1", status: "canceled" }));
    await api.revokeSubscription("sub_1");
    expect(calls).toEqual([{ url: "https://sandbox-api.polar.sh/v1/subscriptions/sub_1", method: "DELETE", body: undefined }]);
  });

  test("one Polar already ended or does not know is done", async () => {
    await answering(new Response(JSON.stringify({ error: "AlreadyCanceledSubscription", detail: "already canceled" }), { status: 403 })).api.revokeSubscription("sub_1");
    await answering(new Response(JSON.stringify({ error: "ResourceNotFound" }), { status: 404 })).api.revokeSubscription("sub_1");
  });

  test("any other refusal reaches the caller", async () => {
    const { api } = answering(new Response(JSON.stringify({ error: "NotPermitted" }), { status: 403 }));
    await expect(api.revokeSubscription("sub_1")).rejects.toMatchObject({ name: "PolarError", status: 403 });
  });
});
