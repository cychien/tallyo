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

const input = { productId: "prod-1", orgId: "org_abcdef12" as OrgId, customerEmail: "a@nomail.test", successUrl: "https://app.test/billing" };

describe("polarApi.createCheckout", () => {
  test("prefills the customer's email, and opens the checkout without it when Polar refuses the address", async () => {
    const { api, bodies } = recorder([new Response(REJECTED_EMAIL, { status: 422 }), Response.json({ url: "https://sandbox.polar.sh/checkout/c1" })]);
    expect(await api.createCheckout(input)).toEqual({ url: "https://sandbox.polar.sh/checkout/c1" });
    expect(bodies).toEqual([
      { products: ["prod-1"], external_customer_id: "org_abcdef12", success_url: "https://app.test/billing", customer_email: "a@nomail.test" },
      { products: ["prod-1"], external_customer_id: "org_abcdef12", success_url: "https://app.test/billing" },
    ]);
  });

  test("any other refusal reaches the caller", async () => {
    const { api, bodies } = recorder([new Response(JSON.stringify({ detail: [{ loc: ["body", "products"], msg: "unknown product" }] }), { status: 422 })]);
    await expect(api.createCheckout(input)).rejects.toMatchObject({ name: "PolarError", status: 422 });
    expect(bodies).toHaveLength(1);
  });
});
