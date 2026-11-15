import { handleDemoApi, isDemoApi } from "./src/lib/demo-proxy";
import { homeRedirect, VARY } from "./src/lib/locale-redirect";

/**
 * gettallyo.com: static pages from `dist/`, served without running this script, except the two
 * paths `run_worker_first` sends here: the home page, sent to /en/ for English readers
 * (src/lib/locale-redirect.ts), and the public demo's caching proxy (src/lib/demo-proxy.ts).
 */
interface Env {
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
  readonly APP_ORIGIN: string;
  readonly DEMO_TOKEN?: string;
  /** Uncached demo calls per visitor, and for all visitors together. */
  readonly DEMO_VISITOR_LIMIT: RateLimit;
  readonly DEMO_TOTAL_LIMIT: RateLimit;
}

interface RateLimit {
  limit(options: { readonly key: string }): Promise<{ readonly success: boolean }>;
}

interface Context {
  waitUntil(work: Promise<unknown>): void;
}

declare const caches: { readonly default: { match(request: Request): Promise<Response | undefined>; put(request: Request, response: Response): Promise<void> } };

export default {
  async fetch(request: Request, env: Env, context: Context): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/") return homeRedirect(request) ?? withVary(await env.ASSETS.fetch(request));
    if (!isDemoApi(url)) return env.ASSETS.fetch(request);
    if (!env.DEMO_TOKEN) return new Response(null, { status: 503 });
    return handleDemoApi(
      request,
      { APP_ORIGIN: env.APP_ORIGIN, DEMO_TOKEN: env.DEMO_TOKEN },
      {
        cache: caches.default,
        allow: async (visitor) => (await env.DEMO_VISITOR_LIMIT.limit({ key: visitor })).success && (await env.DEMO_TOTAL_LIMIT.limit({ key: "all" })).success,
        waitUntil: (work) => context.waitUntil(work),
      },
    );
  },
};

function withVary(response: Response): Response {
  const varied = new Response(response.body, response);
  varied.headers.set("vary", VARY);
  return varied;
}
