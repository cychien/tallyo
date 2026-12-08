import { beforeEach, describe, expect, test, vi } from "vitest";

import type { CostLine } from "../../costs/period.js";
import { type MonthlyRevenue, polarRevenue } from "../../costs/revenue.js";
import { costLines } from "../../costs/snapshot.js";
import { type CostsEnv, costsWorker } from "./costs.js";

vi.mock("../../costs/snapshot.js", async (original) => ({ ...(await original<object>()), costLines: vi.fn() }));
vi.mock("../../costs/revenue.js", () => ({ polarRevenue: vi.fn() }));

const KEY = "k".repeat(48);
const line = (usd: number): CostLine => ({ provider: "p", item: "i", usd, basis: "invoice" });
const fulfilled = (usd: number) => ({ status: "fulfilled" as const, value: [line(usd)] });
const rejected = { status: "rejected" as const, reason: new Error("data older than 32 days") };
const revenue = (month: string, usd: number, now: Date): MonthlyRevenue => ({ month, currency: "USD", revenue: usd, netRevenue: usd * 0.9, orders: 3, updatedAt: now.toISOString() });

function harness() {
  const entries = new Map<string, string>();
  const env: CostsEnv = {
    COSTS: {
      get: async (key) => JSON.parse(entries.get(key) ?? "null"),
      put: async (key, value) => void entries.set(key, value),
      list: async ({ prefix }) => ({ keys: [...entries.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
    },
    COSTS_API_KEY: KEY,
    CLOUDFLARE_ACCOUNT_ID: "account",
    CLOUDFLARE_API_TOKEN: "token",
    NEON_ORG_ID: "org",
    NEON_API_KEY: "neon",
    AWS_ACCESS_KEY_ID: "id",
    AWS_SECRET_ACCESS_KEY: "secret",
    POLAR_ACCESS_TOKEN: "polar",
  };
  const call = (method: string, path: string, key: string | null = KEY) =>
    costsWorker.fetch(new Request(`https://ops.gettallyo.com${path}`, { method, headers: key === null ? {} : { authorization: `Bearer ${key}` } }), env);
  const cron = (at: string) => costsWorker.scheduled({ cron: "0 6 1 * *", scheduledTime: Date.parse(at) }, env);
  return { call, cron, entries };
}

beforeEach(() => {
  vi.mocked(costLines).mockReset();
  vi.mocked(polarRevenue).mockReset().mockImplementation(async (_token, { month }, now) => revenue(month, 100, now));
});

describe("costs Worker", () => {
  test("refuses a request without the key or with another one", async () => {
    const { call } = harness();
    expect((await call("GET", "/costs", null)).status).toBe(401);
    expect((await call("GET", "/costs", "k".repeat(47))).status).toBe(401);
    expect((await call("GET", "/costs", `${KEY}x`)).status).toBe(401);
    expect((await call("GET", "/revenue", null)).status).toBe(401);
  });

  test("the 1st's cron records last month, and GET lists the months oldest first", async () => {
    const { call, cron } = harness();
    vi.mocked(costLines).mockResolvedValue({ aws: fulfilled(102.89), cloudflare: fulfilled(27.06), neon: fulfilled(18.73) });
    await cron("2026-12-01T06:00:00Z");
    await cron("2026-11-01T06:00:00Z");

    const response = await call("GET", "/costs");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { months: { month: string; providers: object; total: number }[] };
    expect(body.months.map((m) => m.month)).toEqual(["2026-10", "2026-11"]);
    expect(body.months[1]).toMatchObject({ providers: { aws: 102.89, cloudflare: 27.06, neon: 18.73 }, total: 148.68 });
  });

  test("the 4th's cron refreshes AWS and keeps Cloudflare once its analytics have expired", async () => {
    const { call, cron } = harness();
    vi.mocked(costLines).mockResolvedValueOnce({ aws: fulfilled(102.89), cloudflare: fulfilled(27.06), neon: fulfilled(18.73) });
    await cron("2026-12-01T06:00:00Z");
    vi.mocked(costLines).mockResolvedValueOnce({ aws: fulfilled(108.03), cloudflare: rejected, neon: fulfilled(18.73) });
    await cron("2026-12-04T06:00:00Z");

    const body = (await (await call("GET", "/costs")).json()) as { months: { providers: object; total: number }[] };
    expect(body.months[0]).toMatchObject({ providers: { aws: 108.03, cloudflare: 27.06, neon: 18.73 }, total: 153.82 });
  });

  test("recomputes a finished month on request, never the running one", async () => {
    const { call } = harness();
    vi.mocked(costLines).mockResolvedValue({ aws: fulfilled(1), cloudflare: fulfilled(2), neon: fulfilled(3) });
    expect((await call("POST", "/costs/2026-11")).status).toBe(200);
    expect((await call("POST", `/costs/${new Date().toISOString().slice(0, 7)}`)).status).toBe(400);
    expect((await call("POST", "/costs/2099-01")).status).toBe(400);
  });

  test("the cron records last month's revenue beside its spend, and GET /revenue lists the months oldest first", async () => {
    const { call, cron } = harness();
    vi.mocked(costLines).mockResolvedValue({ aws: fulfilled(1), cloudflare: fulfilled(2), neon: fulfilled(3) });
    await cron("2026-12-01T06:00:00Z");
    await cron("2026-11-01T06:00:00Z");

    const body = (await (await call("GET", "/revenue")).json()) as { currency: string; months: MonthlyRevenue[] };
    expect(body.currency).toBe("USD");
    expect(body.months.map((m) => m.month)).toEqual(["2026-10", "2026-11"]);
    expect(body.months[1]).toMatchObject({ revenue: 100, netRevenue: 90, orders: 3 });
    const costs = (await (await call("GET", "/costs")).json()) as { months: { month: string }[] };
    expect(costs.months.map((m) => m.month)).toEqual(["2026-10", "2026-11"]);
  });

  test("a provider that fails the cron does not stop the other ledger, and the cron still reports it", async () => {
    const { call, cron } = harness();
    vi.mocked(costLines).mockResolvedValue({ aws: fulfilled(1), cloudflare: fulfilled(2), neon: fulfilled(3) });
    vi.mocked(polarRevenue).mockRejectedValueOnce(new Error("Polar GET /metrics/: 503"));
    await expect(cron("2026-12-01T06:00:00Z")).rejects.toThrow("Polar GET /metrics/: 503");
    expect(((await (await call("GET", "/costs")).json()) as { months: unknown[] }).months).toHaveLength(1);
    expect(((await (await call("GET", "/revenue")).json()) as { months: unknown[] }).months).toHaveLength(0);

    vi.mocked(costLines).mockResolvedValue({ aws: rejected, cloudflare: rejected, neon: rejected });
    await expect(cron("2026-11-01T06:00:00Z")).rejects.toThrow("No aws costs for 2026-10");
    const months = ((await (await call("GET", "/revenue")).json()) as { months: MonthlyRevenue[] }).months;
    expect(months.map((m) => m.month)).toEqual(["2026-10"]);
  });

  test("recomputes a finished month's revenue on request, never the running one", async () => {
    const { call } = harness();
    const response = await call("POST", "/revenue/2026-11");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ month: "2026-11", revenue: 100 });
    expect((await call("POST", `/revenue/${new Date().toISOString().slice(0, 7)}`)).status).toBe(400);
    expect(vi.mocked(polarRevenue)).toHaveBeenCalledTimes(1);
  });

  test("answers 404 for any other path", async () => {
    const { call } = harness();
    expect((await call("GET", "/")).status).toBe(404);
    expect((await call("DELETE", "/costs")).status).toBe(404);
    expect((await call("GET", "/costs/2026-11")).status).toBe(404);
    expect((await call("POST", "/revenue")).status).toBe(404);
    expect((await call("GET", "/revenues")).status).toBe(404);
  });
});
