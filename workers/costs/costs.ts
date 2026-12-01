import { period, previousMonth } from "../../costs/period.js";
import { costLines, type CostSources, type MonthlyCosts, PROVIDERS, snapshot } from "../../costs/snapshot.js";

/**
 * The costs Worker on ops.gettallyo.com: Tallyo's monthly spend per provider (AWS, Cloudflare, Neon)
 * for other projects to read, never for browsers. Every request needs `Authorization: Bearer
 * <COSTS_API_KEY>`.
 *
 *   GET  /costs          every recorded month, oldest first
 *   POST /costs/YYYY-MM  recomputes a finished month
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
}

export interface CostsStore {
  get(key: string, options: { type: "json" }): Promise<unknown>;
  put(key: string, value: string): Promise<void>;
  list(options: { prefix: string; cursor?: string }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>;
}

const monthKey = (month: string) => `month:${month}`;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export const costsWorker = {
  async fetch(request: Request, env: CostsEnv): Promise<Response> {
    if (!(await authorized(request, env.COSTS_API_KEY))) return json({ error: "unauthorized" }, 401);
    const { pathname } = new URL(request.url);
    if (request.method === "GET" && pathname === "/costs") return json({ currency: "USD", months: await recordedMonths(env.COSTS) });
    const recompute = /^\/costs\/(\d{4}-\d{2})$/.exec(pathname);
    if (request.method === "POST" && recompute) {
      const month = recompute[1]!;
      if (month >= new Date().toISOString().slice(0, 7)) return json({ error: "month_not_finished" }, 400);
      return json(await refresh(env, month, new Date()));
    }
    return json({ error: "not_found" }, 404);
  },

  async scheduled(controller: ScheduledController, env: CostsEnv): Promise<void> {
    const now = new Date(controller.scheduledTime);
    await refresh(env, previousMonth(now), now);
  },
};

/** Recomputes a month from every provider that answers, keeping the stored amount of any that does not. */
export async function refresh(env: CostsEnv, month: string, now: Date): Promise<MonthlyCosts> {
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
  const previous = (await env.COSTS.get(monthKey(month), { type: "json" })) as MonthlyCosts | null;
  const next = snapshot(month, answered, previous, now);
  await env.COSTS.put(monthKey(month), JSON.stringify(next));
  return next;
}

async function recordedMonths(store: CostsStore): Promise<MonthlyCosts[]> {
  const names: string[] = [];
  for (let cursor: string | undefined; ; ) {
    const page = await store.list({ prefix: monthKey(""), ...(cursor ? { cursor } : {}) });
    names.push(...page.keys.map((k) => k.name));
    if (page.list_complete) break;
    cursor = page.cursor;
  }
  const months = await Promise.all(names.sort().map((name) => store.get(name, { type: "json" }) as Promise<MonthlyCosts>));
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
