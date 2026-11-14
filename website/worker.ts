import { handleDemoApi, isDemoApi } from "./src/lib/demo-proxy";

/**
 * gettallyo.com: static pages from `dist/`, served without running this script, and the public
 * demo's caching proxy (src/lib/demo-proxy.ts), the one path `run_worker_first` sends here.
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
    if (!isDemoApi(new URL(request.url))) return env.ASSETS.fetch(request);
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
