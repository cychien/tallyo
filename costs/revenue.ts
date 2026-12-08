import { isoDate, type Period } from "./period.js";

/** One month of what Tallyo's customers paid through Polar, in USD. */
export type MonthlyRevenue = {
  readonly month: string;
  readonly currency: "USD";
  /** Paid orders' subtotals, before tax and Polar's fees. */
  readonly revenue: number;
  /** `revenue` after Polar's and the payment processor's fees. */
  readonly netRevenue: number;
  readonly orders: number;
  readonly updatedAt: string;
};

const API = "https://api.polar.sh/v1";
// Unpinned requests follow Polar's Current version, which changes every quarter.
const VERSION = "2026-10";
const METRICS = ["revenue", "net_revenue", "orders"] as const;

type Totals = Record<(typeof METRICS)[number], number | null>;

/** Polar's metrics already convert orders in other currencies to USD at the day's rate. */
export async function polarRevenue(accessToken: string, { month, start, end }: Period, now: Date): Promise<MonthlyRevenue> {
  const query = new URLSearchParams({
    start_date: isoDate(start),
    end_date: isoDate(new Date(end.getTime() - 1)),
    interval: "month",
    timezone: "UTC",
  });
  for (const metric of METRICS) query.append("metrics", metric);
  const response = await fetch(`${API}/metrics/?${query}`, {
    headers: { authorization: `Bearer ${accessToken}`, "polar-version": VERSION, accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Polar GET /metrics/: ${response.status} ${(await response.text()).slice(0, 300)}`);
  const { totals } = (await response.json()) as { totals: Totals };
  const total = (metric: keyof Totals) => {
    const value = totals[metric];
    if (typeof value !== "number") throw new Error(`Polar metrics answered no ${metric} for ${month}`);
    return value;
  };
  const usd = (metric: keyof Totals) => Math.round(total(metric)) / 100;
  return { month, currency: "USD", revenue: usd("revenue"), netRevenue: usd("net_revenue"), orders: total("orders"), updatedAt: now.toISOString() };
}
