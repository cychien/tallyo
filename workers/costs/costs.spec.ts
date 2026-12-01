import { beforeEach, describe, expect, test, vi } from "vitest";

import type { CostLine } from "../../costs/period.js";
import { costLines } from "../../costs/snapshot.js";
import { type CostsEnv, costsWorker } from "./costs.js";

vi.mock("../../costs/snapshot.js", async (original) => ({ ...(await original<object>()), costLines: vi.fn() }));

const KEY = "k".repeat(48);
const line = (usd: number): CostLine => ({ provider: "p", item: "i", usd, basis: "invoice" });
const fulfilled = (usd: number) => ({ status: "fulfilled" as const, value: [line(usd)] });
const rejected = { status: "rejected" as const, reason: new Error("data older than 32 days") };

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
  };
  const call = (method: string, path: string, key: string | null = KEY) =>
    costsWorker.fetch(new Request(`https://ops.gettallyo.com${path}`, { method, headers: key === null ? {} : { authorization: `Bearer ${key}` } }), env);
  const cron = (at: string) => costsWorker.scheduled({ cron: "0 6 1 * *", scheduledTime: Date.parse(at) }, env);
  return { call, cron, entries };
}

beforeEach(() => vi.mocked(costLines).mockReset());

describe("costs Worker", () => {
  test("refuses a request without the key or with another one", async () => {
    const { call } = harness();
    expect((await call("GET", "/costs", null)).status).toBe(401);
    expect((await call("GET", "/costs", "k".repeat(47))).status).toBe(401);
    expect((await call("GET", "/costs", `${KEY}x`)).status).toBe(401);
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

  test("answers 404 for any other path", async () => {
    const { call } = harness();
    expect((await call("GET", "/")).status).toBe(404);
    expect((await call("DELETE", "/costs")).status).toBe(404);
  });
});
