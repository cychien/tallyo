import { embedConfigKey, type EmbedEdgeConfig } from "../../embeds/types.js";

/**
 * `GET /w/<embed id>?path=/page`: an embedded widget's data for the embed script (分享與嵌入). Every
 * visitor of every embedding site reads it, so the app is kept out of their way:
 *
 * - An id the app never published to the edge KV (`emb:<id>`) is answered 404 here.
 * - Answers come from the edge cache, shared by every visitor; the app says how long to keep one and
 *   whether it differs by page (an online widget counting one page).
 * - Only a miss reaches the app (with EMBED_TOKEN, so nobody goes around the cache), and misses are
 *   rate limited per visitor and in total, so no crafted request can load the app or ClickHouse.
 * - The accent is drawn from the KV on every answer, so a color change shows within the KV's minute
 *   instead of when the cached data expires. Answers with and without the Tallyo mark are cached
 *   apart, by the KV's `mark`, so a plan change shows as fast.
 */
export interface WidgetEnv {
  readonly APP_ORIGIN?: string;
  readonly EMBED_TOKEN?: string;
  readonly EDGE_CONFIG: Pick<KVNamespace, "get">;
  /** Uncached widget reads per visitor, and for all visitors together. */
  readonly WIDGET_VISITOR_LIMIT?: RateLimit;
  readonly WIDGET_TOTAL_LIMIT?: RateLimit;
}

export interface RateLimit {
  limit(options: { readonly key: string }): Promise<{ readonly success: boolean }>;
}

export interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

const ID = /^emb_[A-Za-z0-9]{6,32}$/;
const MAX_PATH_LENGTH = 300;
/** How long a 404 from the app (its site deleted, the embed revoked) is kept, so it does not ask again. */
const MISSING_TTL_SECONDS = 300;
/** The KV keeps a read at the edge this long: how fast a color change shows. */
const CONFIG_CACHE_SECONDS = 60;
const TTL_HEADER = "x-tallyo-ttl";
const VARY_PATH_HEADER = "x-tallyo-vary-path";

export function isWidgetRequest(request: Request, pathname: string): boolean {
  return request.method === "GET" && pathname.startsWith("/w/");
}

function cacheKey(id: string, config: EmbedEdgeConfig, path: string | null): Request {
  return new Request(`https://widget-cache.internal/${id}${config.mark === false ? "/unmarked" : ""}${path === null ? "" : `?path=${encodeURIComponent(path)}`}`);
}

function answer(body: BodyInit | null, status: number, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { "access-control-allow-origin": "*", ...headers } });
}

/** The cached payload in the current accent. */
async function drawn(cached: Response, config: EmbedEdgeConfig): Promise<Response> {
  if (cached.status !== 200) return answer(null, cached.status);
  const payload = (await cached.json()) as Record<string, unknown>;
  return answer(JSON.stringify({ ...payload, accent: config.accent }), 200, { "content-type": "application/json" });
}

export async function serveWidget(request: Request, env: WidgetEnv, cache: EdgeCache | undefined, waitUntil: (work: Promise<unknown>) => void): Promise<Response> {
  const url = new URL(request.url);
  const id = url.pathname.slice("/w/".length);
  if (!ID.test(id)) return answer(null, 404);
  const config = (await env.EDGE_CONFIG.get(embedConfigKey(id), { type: "json", cacheTtl: CONFIG_CACHE_SECONDS })) as EmbedEdgeConfig | null;
  if (!config) return answer(null, 404);
  const rawPath = url.searchParams.get("path");
  const path = rawPath && rawPath.startsWith("/") && rawPath.length <= MAX_PATH_LENGTH ? rawPath : "/";

  const shared = await cache?.match(cacheKey(id, config, null));
  if (shared && shared.headers.get(VARY_PATH_HEADER) !== "1") return drawn(shared, config);
  if (shared) {
    const perPage = await cache?.match(cacheKey(id, config, path));
    if (perPage) return drawn(perPage, config);
  }

  const visitor = request.headers.get("cf-connecting-ip") ?? "local";
  const allowed = (await (env.WIDGET_VISITOR_LIMIT?.limit({ key: visitor }) ?? { success: true })).success && (await (env.WIDGET_TOTAL_LIMIT?.limit({ key: "all" }) ?? { success: true })).success;
  if (!allowed) return answer(null, 429, { "retry-after": "60" });
  if (!env.APP_ORIGIN || !env.EMBED_TOKEN) return answer(null, 503);

  const upstream = await fetch(`${env.APP_ORIGIN}/_parlor/tallyo/embeds/${id}?path=${encodeURIComponent(path)}`, { headers: { authorization: `Bearer ${env.EMBED_TOKEN}` } });
  if (upstream.status !== 200 && upstream.status !== 404) return answer(null, upstream.status);
  const body = upstream.status === 200 ? await upstream.text() : null;
  const ttl = upstream.status === 404 ? MISSING_TTL_SECONDS : Number(upstream.headers.get(TTL_HEADER) ?? "60") || 60;
  const varies = upstream.headers.get(VARY_PATH_HEADER) === "1";
  const stored = new Response(body, { status: upstream.status, headers: { "content-type": "application/json", "cache-control": `public, max-age=${ttl}`, ...(varies ? { [VARY_PATH_HEADER]: "1" } : {}) } });
  if (cache) {
    if (varies) {
      const marker = new Response(null, { headers: { "cache-control": "public, max-age=86400", [VARY_PATH_HEADER]: "1" } });
      waitUntil(Promise.all([cache.put(cacheKey(id, config, path), stored.clone()), cache.put(cacheKey(id, config, null), marker)]));
    } else {
      waitUntil(cache.put(cacheKey(id, config, null), stored.clone()));
    }
  }
  return drawn(stored, config);
}
