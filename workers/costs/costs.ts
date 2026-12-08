import { period, previousMonth } from "../../costs/period.js";
import { type MonthlyRevenue, polarRevenue } from "../../costs/revenue.js";
import { costLines, type CostSources, type MonthlyCosts, PROVIDERS, snapshot } from "../../costs/snapshot.js";

/**
 * The costs Worker on ops.gettallyo.com: Tallyo's monthly spend per provider (AWS, Cloudflare, Neon)
 * and its revenue through Polar, for other projects to read, never for browsers. Every request needs
 * `Authorization: Bearer <COSTS_API_KEY>`.
 *
 *   GET  /costs            every recorded month's spend, oldest first
 *   POST /costs/YYYY-MM    recomputes a finished month's spend
 *   GET  /revenue          every recorded month's revenue, oldest first
 *   POST /revenue/YYYY-MM  recomputes a finished month's revenue
 *
 * Crons recompute the previous month on the 1st, while Cloudflare's analytics still hold all of it
 * (32 days), and on the 4th, after AWS has posted the month's tax.
 */
export interface CostsEnv {
  readonly COSTS: CostsStore;
  readonly COSTS_API_KEY: string;
  readonly CLOUDFLARE_ACCOUNT_ID: string;
  readonly CLOUDFLARE_API_TOKEN: string;
  readonly NEON_ORG_ID: string;
  readonly NEON_API_KEY: string;
  readonly AWS_ACCESS_KEY_ID: string;
  readonly AWS_SECRET_ACCESS_KEY: string;
  /** A Polar production organization token with `metrics:read` only. */
  readonly POLAR_ACCESS_TOKEN: string;
}

export interface CostsStore {
  get(key: string, options: { type: "json" }): Promise<unknown>;
  put(key: string, value: string): Promise<void>;
  list(options: { prefix: string; cursor?: string }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>;
}

const LEDGERS = {
  costs: { prefix: "month:", refresh: refreshCosts },
  revenue: { prefix: "revenue:", refresh: refreshRevenue },
} as const;
type Ledger = keyof typeof LEDGERS;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export const costsWorker = {
  async fetch(request: Request, env: CostsEnv): Promise<Response> {
    if (!(await authorized(request, env.COSTS_API_KEY))) return json({ error: "unauthorized" }, 401);
    const route = /^\/(costs|revenue)(?:\/(\d{4}-\d{2}))?$/.exec(new URL(request.url).pathname);
    if (!route) return json({ error: "not_found" }, 404);
    const ledger = route[1] as Ledger;
    const month = route[2];
    if (request.method === "GET" && !month) return json({ currency: "USD", months: await recordedMonths(env.COSTS, LEDGERS[ledger].prefix) });
    if (request.method === "POST" && month) {
      if (month >= new Date().toISOString().slice(0, 7)) return json({ error: "month_not_finished" }, 400);
      return json(await LEDGERS[ledger].refresh(env, month, new Date()));
    }
    return json({ error: "not_found" }, 404);
  },

  async scheduled(controller: ScheduledController, env: CostsEnv): Promise<void> {
    const now = new Date(controller.scheduledTime);
    const month = previousMonth(now);
    const results = await Promise.allSettled([refreshCosts(env, month, now), refreshRevenue(env, month, now)]);
    const failures = results.flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
    if (failures.length > 0) throw new AggregateError(failures, `costs ${month}: ${failures.map(String).join("; ")}`);
  },
};

/** Recomputes a month's spend from every provider that answers, keeping the stored amount of any that does not. */
export async function refreshCosts(env: CostsEnv, month: string, now: Date): Promise<MonthlyCosts> {
  const sources: CostSources = {
    aws: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY },
    cloudflare: { token: env.CLOUDFLARE_API_TOKEN, accountId: env.CLOUDFLARE_ACCOUNT_ID },
    neon: { apiKey: env.NEON_API_KEY, orgId: env.NEON_ORG_ID },
  };
  const results = await costLines(sources, period(month, now));
  const answered = Object.fromEntries(PROVIDERS.flatMap((p) => (results[p].status === "fulfilled" ? [[p, results[p].value]] : [])));
  for (const provider of PROVIDERS) {
    const result = results[provider];
    if (result.status === "rejected") console.error(`costs ${month}: ${provider} did not answer: ${String(result.reason)}`);
  }
  const key = `${LEDGERS.costs.prefix}${month}`;
  const previous = (await env.COSTS.get(key, { type: "json" })) as MonthlyCosts | null;
  const next = snapshot(month, answered, previous, now);
  await env.COSTS.put(key, JSON.stringify(next));
  return next;
}

/** Polar keeps every order, so a month that fails now is recomputed whole by the next run. */
export async function refreshRevenue(env: CostsEnv, month: string, now: Date): Promise<MonthlyRevenue> {
  const next = await polarRevenue(env.POLAR_ACCESS_TOKEN, period(month, now), now);
  await env.COSTS.put(`${LEDGERS.revenue.prefix}${month}`, JSON.stringify(next));
  return next;
}

async function recordedMonths(store: CostsStore, prefix: string): Promise<unknown[]> {
  const names: string[] = [];
  for (let cursor: string | undefined; ; ) {
    const page = await store.list({ prefix, ...(cursor ? { cursor } : {}) });
    names.push(...page.keys.map((k) => k.name));
    if (page.list_complete) break;
    cursor = page.cursor;
  }
  const months = await Promise.all(names.sort().map((name) => store.get(name, { type: "json" })));
  return months.filter(Boolean);
}

/** Compares digests, so the time taken says nothing about how much of the key matched. */
async function authorized(request: Request, key: string): Promise<boolean> {
  const digest = (value: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const [given, expected] = await Promise.all([digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${key}`)]);
  const a = new Uint8Array(given);
  const b = new Uint8Array(expected);
  let difference = key.length === 0 ? 1 : 0;
  for (let i = 0; i < a.length; i++) difference |= a[i]! ^ b[i]!;
  return difference === 0;
}
