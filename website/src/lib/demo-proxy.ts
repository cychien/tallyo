import { DEMO_ACTIONS, DEMO_API_PATH, demoTokenFor } from "../../../demo/identity.js";
import { isLocale, type Locale } from "../../../i18n/index.js";

/**
 * The public demo's only way into the app (demo/identity.ts). Every visitor's demo sends the same
 * few reads, so answers are kept at the edge and shared: the app sees about one call per distinct
 * read per few minutes however many people open the demo, and a visitor's own exploring that
 * misses the cache is rate limited. The app only knows the demo by `DEMO_TOKEN`, from which this
 * derives the token of the store the path names (`/demo/api/<locale>/actions/<name>`); the browser
 * never holds it, and each store's answers are cached apart.
 */
export interface DemoProxyEnv {
  /** The app, e.g. https://app.gettallyo.com; the demo runs there, so it is also the only origin allowed to call. */
  readonly APP_ORIGIN: string;
  readonly DEMO_TOKEN: string;
}

export interface DemoProxyDeps {
  /** The edge cache; absent in development, where every call goes through. */
  readonly cache?: EdgeCache | undefined;
  /** False once this caller has made too many uncached calls. */
  readonly allow?: ((key: string) => Promise<boolean>) | undefined;
  readonly waitUntil?: ((work: Promise<unknown>) => void) | undefined;
}

export interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

/** `/demo/api/<locale>/actions/<name>`, or `/demo/api/actions/<name>` from the demo before it had a store per language, which is zh-TW's. */
const DEMO_CALL = new RegExp(`^${DEMO_API_PATH}/(?:([A-Za-z-]+)/)?actions/([A-Za-z]+)$`);
const MAX_BODY_BYTES = 16_384;
/** Seconds an answer is shared. The demo's data changes hourly; the live count is the only quick one. */
const TTL: Readonly<Record<string, number>> = { getLiveVisitors: 120, query: 900, suggestValues: 900, listVisitors: 900 };
const DEFAULT_TTL = 3_600;

export function isDemoApi(url: URL): boolean {
  return url.pathname.startsWith(`${DEMO_API_PATH}/`);
}

function demoCall(url: URL): { readonly locale: Locale; readonly name: string } | null {
  const match = DEMO_CALL.exec(url.pathname);
  if (!match) return null;
  const locale = match[1] ?? "zh-TW";
  return isLocale(locale) ? { locale, name: match[2]! } : null;
}

export async function handleDemoApi(request: Request, env: DemoProxyEnv, deps: DemoProxyDeps = {}): Promise<Response> {
  const cors = corsHeaders(request, env);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return failure(405, "invalid_input", "Use POST.", cors);
  const call = demoCall(new URL(request.url));
  if (!call || !DEMO_ACTIONS.has(call.name)) return failure(404, "not_found", "The demo cannot call this.", cors);
  const { locale, name } = call;
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) return failure(413, "invalid_input", "The request is too large.", cors);

  const key = new Request(`https://demo-cache.internal/${locale}/${name}/${await sha256(body)}`);
  const cached = await deps.cache?.match(key);
  if (cached) return withHeaders(cached, cors);

  const caller = request.headers.get("cf-connecting-ip") ?? "local";
  if (deps.allow && !(await deps.allow(caller))) return failure(429, "rate_limited", "Too many requests to the demo. Try again in a minute.", cors);

  const upstream = await fetch(`${env.APP_ORIGIN}/_parlor/actions/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${demoTokenFor(env.DEMO_TOKEN, locale)}` },
    body,
  });
  const text = await upstream.text();
  const response = new Response(text, { status: upstream.status, headers: { "content-type": upstream.headers.get("content-type") ?? "application/json" } });
  if (upstream.ok && deps.cache && !refreshing(text)) {
    const shared = response.clone();
    shared.headers.set("cache-control", `public, max-age=${TTL[name] ?? DEFAULT_TTL}`);
    const stored = deps.cache.put(key, shared);
    if (deps.waitUntil) deps.waitUntil(stored);
    else await stored;
  }
  return withHeaders(response, cors);
}

/**
 * The app answers a report from its stored snapshot at once and recomputes it in the background,
 * marking the answer `refreshing`. Signed-in pages update when the new one lands; the demo has no
 * sync, so such an answer is passed on but never shared, or one stale result would be shown for the
 * cache's whole lifetime.
 */
function refreshing(text: string): boolean {
  try {
    return (JSON.parse(text) as { readonly data?: { readonly refreshing?: unknown } }).data?.refreshing === true;
  } catch {
    return false;
  }
}

function corsHeaders(request: Request, env: DemoProxyEnv): Headers {
  const headers = new Headers({ vary: "Origin" });
  if (request.headers.get("origin") !== env.APP_ORIGIN) return headers;
  headers.set("access-control-allow-origin", env.APP_ORIGIN);
  headers.set("access-control-allow-methods", "POST");
  headers.set("access-control-allow-headers", request.headers.get("access-control-request-headers") ?? "content-type");
  headers.set("access-control-max-age", "86400");
  return headers;
}

function withHeaders(response: Response, extra: Headers): Response {
  const headers = new Headers(response.headers);
  headers.delete("cache-control");
  for (const [name, value] of extra) headers.set(name, value);
  return new Response(response.body, { status: response.status, headers });
}

function failure(status: number, code: string, message: string, cors: Headers): Response {
  const headers = new Headers(cors);
  headers.set("content-type", "application/json");
  return new Response(JSON.stringify({ error: { code, message } }), { status, headers });
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
