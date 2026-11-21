import { describe, expect, test } from "vitest";

import { polarClient, polarOrder, PolarRefused } from "./polar.js";

describe("Polar client", () => {
  test("a token production does not know is tried on the sandbox", async () => {
    const asked: string[] = [];
    const client = polarClient(async (input) => {
      const url = String(input);
      asked.push(new URL(url).host);
      return url.startsWith("https://api.polar.sh") ? new Response("{}", { status: 401 }) : Response.json({ items: [{ id: "org-1", name: "Senshop" }] });
    });
    expect(await client.organization("polar_oat_x")).toEqual({ id: "org-1", name: "Senshop", environment: "sandbox" });
    expect(asked).toEqual(["api.polar.sh", "sandbox-api.polar.sh"]);
  });

  test("a token both environments refuse is refused; one lacking a scope is not tried twice", async () => {
    await expect(polarClient(async () => new Response("{}", { status: 401 })).organization("x")).rejects.toMatchObject({ unauthorized: true });
    let calls = 0;
    await expect(
      polarClient(async () => {
        calls++;
        return new Response("{}", { status: 403 });
      }).organization("x"),
    ).rejects.toBeInstanceOf(PolarRefused);
    expect(calls).toBe(1);
  });

  test("the webhook is created for paid orders, raw, at the given URL; a gone endpoint deletes quietly", async () => {
    const requests: { url: string; method: string; body: unknown }[] = [];
    const client = polarClient(async (input, init) => {
      requests.push({ url: String(input), method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return init?.method === "DELETE" ? new Response(null, { status: 404 }) : Response.json({ id: "we_1", secret: "whsec_abc" });
    });
    expect(await client.createWebhook("t", "production", "https://app.test/hook?connection=rev_1")).toEqual({ id: "we_1", secret: "whsec_abc" });
    await client.deleteWebhook("t", "sandbox", "we_1");
    expect(requests).toEqual([
      { url: "https://api.polar.sh/v1/webhooks/endpoints", method: "POST", body: { url: "https://app.test/hook?connection=rev_1", format: "raw", events: ["order.paid"] } },
      { url: "https://sandbox-api.polar.sh/v1/webhooks/endpoints/we_1", method: "DELETE", body: undefined },
    ]);
  });
});

describe("Polar orders", () => {
  test("amounts leave the smallest unit, except for currencies that have none", () => {
    const base = { id: "o", net_amount: 199000, created_at: "2026-11-21T00:00:00Z" };
    expect(polarOrder({ ...base, currency: "twd" })).toMatchObject({ amount: 1990, currency: "TWD" });
    expect(polarOrder({ ...base, currency: "jpy" })).toMatchObject({ amount: 199000, currency: "JPY" });
  });

  test("anything but an order is refused", () => {
    expect(() => polarOrder({ id: "x" })).toThrow();
  });
});
