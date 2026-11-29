import { handleDemoApi, isDemoApi } from "./src/lib/demo-proxy";
import { homeRedirect, legacyEnglishRedirect, VARY } from "./src/lib/locale-redirect";
import { marketOf } from "./src/lib/market";
import { currencyOf } from "./src/lib/plans";
import { handleSharePage, sharePath } from "./src/lib/share-page";

/**
 * gettallyo.com: static pages from `dist/`, served without running this script, except the paths
 * `run_worker_first` sends here: the home page in both languages, priced in the visitor's
 * currency, with the root sent to /zh-tw/ or /zh-cn/ for Chinese readers and the old /en addresses to the
 * root (src/lib/locale-redirect.ts), the public demo's caching proxy (src/lib/demo-proxy.ts), and
 * share links' pages (src/lib/share-page.ts).
 */
interface Env {
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
  readonly APP_ORIGIN: string;
  readonly DEMO_TOKEN?: string;
  /** The app's token for share links (分享與嵌入), the same value as the app's EMBED_TOKEN. */
  readonly EMBED_TOKEN?: string;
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

declare class HTMLRewriter {
  on(selector: string, handlers: { element(element: { setAttribute(name: string, value: string): void }): void }): HTMLRewriter;
  transform(response: Response): Response;
}

export default {
  async fetch(request: Request, env: Env, context: Context): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/") return homeRedirect(request) ?? withVary(await priced(request, env));
    if (url.pathname === "/zh-tw/" || url.pathname === "/zh-cn/") return priced(request, env);
    const legacy = legacyEnglishRedirect(url);
    if (legacy) return legacy;
    const share = sharePath(url);
    if (share) return handleSharePage(request, { APP_ORIGIN: env.APP_ORIGIN, EMBED_TOKEN: env.EMBED_TOKEN }, share, caches.default, (work) => context.waitUntil(work));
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

/**
 * A page for the visitor's country: it holds its prices in every billing currency and a
 * consultation link per market, and `data-currency` and `data-market` on <html> show one of each (layouts/Base.astro). One address answers differently by
 * country, so the answer carries no validator: a browser that kept another country's copy fetches again.
 */
async function priced(request: Request, env: Env): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.delete("if-none-match");
  headers.delete("if-modified-since");
  const page = await env.ASSETS.fetch(new Request(request, { headers }));
  if (!page.ok || !page.headers.get("content-type")?.includes("text/html")) return page;
  const currency = currencyOf(request);
  const market = marketOf(request);
  const rewritten = new HTMLRewriter()
    .on("html", {
      element: (html) => {
        html.setAttribute("data-currency", currency);
        html.setAttribute("data-market", market);
      },
    })
    .transform(page);
  const response = new Response(rewritten.body, rewritten);
  response.headers.delete("etag");
  response.headers.delete("last-modified");
  response.headers.set("cache-control", "private, no-cache");
  return response;
}

function withVary(response: Response): Response {
  const varied = new Response(response.body, response);
  varied.headers.set("vary", VARY);
  return varied;
}
