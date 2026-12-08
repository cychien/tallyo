import { afterEach, describe, expect, test, vi } from "vitest";

import { period } from "./period.js";
import { polarRevenue } from "./revenue.js";

const now = new Date("2026-12-04T06:00:00Z");

function polarAnswers(status: number, body: unknown) {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

describe("polarRevenue", () => {
  test("asks Polar for one UTC month with a pinned version and turns its cents into dollars", async () => {
    const fetch = polarAnswers(200, { periods: [], totals: { revenue: 123_456, net_revenue: 115_998.6, orders: 31 }, metrics: {} });

    const month = await polarRevenue("polar_oat_x", period("2026-11", now), now);

    expect(month).toEqual({ month: "2026-11", currency: "USD", revenue: 1234.56, netRevenue: 1159.99, orders: 31, updatedAt: "2026-12-04T06:00:00.000Z" });
    const [url, init] = fetch.mock.calls[0]!;
    const query = new URL(url).searchParams;
    expect(new URL(url).origin).toBe("https://api.polar.sh");
    expect(Object.fromEntries(query)).toMatchObject({ start_date: "2026-11-01", end_date: "2026-11-30", interval: "month", timezone: "UTC" });
    expect(query.getAll("metrics")).toEqual(["revenue", "net_revenue", "orders"]);
    expect(new Headers(init.headers).get("polar-version")).toBe("2026-10");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer polar_oat_x");
  });

  test("a month without orders is zero, not missing", async () => {
    polarAnswers(200, { periods: [], totals: { revenue: 0, net_revenue: 0, orders: 0 }, metrics: {} });
    expect(await polarRevenue("t", period("2026-02", now), now)).toMatchObject({ revenue: 0, netRevenue: 0, orders: 0 });
  });

  test("fails when Polar refuses or leaves a metric out, rather than recording zero", async () => {
    polarAnswers(403, { error: "insufficient_scope" });
    await expect(polarRevenue("t", period("2026-11", now), now)).rejects.toThrow("Polar GET /metrics/: 403");

    polarAnswers(200, { periods: [], totals: { revenue: 100, net_revenue: null, orders: 1 }, metrics: {} });
    await expect(polarRevenue("t", period("2026-11", now), now)).rejects.toThrow("no net_revenue");
  });
});
