import { describe, expect, it } from "vitest";

import type { CostLine } from "./period.js";
import { type MonthlyCosts, snapshot } from "./snapshot.js";

const line = (provider: string, usd: number): CostLine => ({ provider, item: "item", usd, basis: "invoice" });
const now = new Date("2026-12-04T06:00:00Z");

describe("snapshot", () => {
  it("sums each provider's lines to the cent", () => {
    const month = snapshot("2026-11", { aws: [line("AWS", 102.891), line("AWS", 5.143)], cloudflare: [line("Cloudflare", 27.06)], neon: [line("Neon", 18.726)] }, null, now);
    expect(month).toEqual({ month: "2026-11", currency: "USD", providers: { aws: 108.03, cloudflare: 27.06, neon: 18.73 }, total: 153.82, updatedAt: "2026-12-04T06:00:00.000Z" });
  });

  it("keeps a provider's earlier amount when it no longer answers", () => {
    const previous: MonthlyCosts = { month: "2026-11", currency: "USD", providers: { aws: 102.89, cloudflare: 27.06, neon: 18.7 }, total: 148.65, updatedAt: "2026-12-01T06:00:00.000Z" };
    const month = snapshot("2026-11", { aws: [line("AWS", 108.03)], neon: [line("Neon", 18.73)] }, previous, now);
    expect(month.providers).toEqual({ aws: 108.03, cloudflare: 27.06, neon: 18.73 });
    expect(month.total).toBe(153.82);
  });

  it("refuses a month a provider has never answered for", () => {
    expect(() => snapshot("2026-11", { aws: [line("AWS", 1)], neon: [line("Neon", 1)] }, null, now)).toThrow("No cloudflare costs for 2026-11");
  });
});
