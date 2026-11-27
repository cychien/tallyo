/**
 * `GET /w/<embed id>?path=/page`: an embedded widget's data for the embed script (分享與嵌入). Every
 * visitor of every site reads it, so it is answered from the edge cache, shared by all of them, and
 * only a miss reaches the app (with EMBED_TOKEN, so nobody goes around the cache). The app says how
 * long to keep an answer and whether it differs by page (an online widget counting one page).
 */
export interface WidgetEnv {
  readonly APP_ORIGIN?: string;
  readonly EMBED_TOKEN?: string;
}

export interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

const ID = /^emb_[A-Za-z0-9]{6,32}$/;
const MAX_PATH_LENGTH = 300;
/** How long a missing or revoked embed's 404 is kept, so a removed widget does not hammer the app. */
const MISSING_TTL_SECONDS = 300;
const TTL_HEADER = "x-tallyo-ttl";
const VARY_PATH_HEADER = "x-tallyo-vary-path";

export function isWidgetRequest(request: Request, pathname: string): boolean {
  return request.method === "GET" && pathname.startsWith("/w/");
}

function cacheKey(id: string, path: string | null): Request {
  return new Request(`https://widget-cache.internal/${id}${path === null ? "" : `?path=${encodeURIComponent(path)}`}`);
}

function cors(response: Response): Response {
  const answer = new Response(response.body, response);
  answer.headers.set("access-control-allow-origin", "*");
  answer.headers.delete(TTL_HEADER);
  answer.headers.delete(VARY_PATH_HEADER);
  return answer;
}

export async function serveWidget(request: Request, env: WidgetEnv, cache: EdgeCache | undefined, waitUntil: (work: Promise<unknown>) => void): Promise<Response> {
  const url = new URL(request.url);
  const id = url.pathname.slice("/w/".length);
  if (!ID.test(id)) return cors(new Response(null, { status: 404 }));
  const rawPath = url.searchParams.get("path");
  const path = rawPath && rawPath.startsWith("/") && rawPath.length <= MAX_PATH_LENGTH ? rawPath : "/";

  const shared = await cache?.match(cacheKey(id, null));
  if (shared && shared.headers.get(VARY_PATH_HEADER) !== "1") return cors(shared);
  if (shared) {
    const perPage = await cache?.match(cacheKey(id, path));
    if (perPage) return cors(perPage);
  }
  if (!env.APP_ORIGIN || !env.EMBED_TOKEN) return cors(new Response(null, { status: 503 }));

  const upstream = await fetch(`${env.APP_ORIGIN}/_parlor/tallyo/embeds/${id}?path=${encodeURIComponent(path)}`, { headers: { authorization: `Bearer ${env.EMBED_TOKEN}` } });
  const body = await upstream.text();
  const answer = new Response(body, { status: upstream.status, headers: { "content-type": upstream.headers.get("content-type") ?? "application/json" } });
  if (upstream.status !== 200 && upstream.status !== 404) return cors(answer);

  const ttl = upstream.status === 404 ? MISSING_TTL_SECONDS : Number(upstream.headers.get(TTL_HEADER) ?? "60") || 60;
  const varies = upstream.headers.get(VARY_PATH_HEADER) === "1";
  if (cache) {
    const stored = answer.clone();
    stored.headers.set("cache-control", `public, max-age=${ttl}`);
    if (varies) {
      stored.headers.set(VARY_PATH_HEADER, "1");
      const marker = new Response(null, { headers: { "cache-control": "public, max-age=86400", [VARY_PATH_HEADER]: "1" } });
      waitUntil(Promise.all([cache.put(cacheKey(id, path), stored), cache.put(cacheKey(id, null), marker)]));
    } else {
      waitUntil(cache.put(cacheKey(id, null), stored));
    }
  }
  return cors(answer);
}
