import { defineMessages, HTML_LANG, requestLocale } from "../../i18n/index.js";
import {
  type LinkClickMessage,
  type LinkNamespace,
  linkNamespaceKey,
  type LinkRoute,
  linkRouteKey,
} from "../../ingest/index.js";

/**
 * The link Worker on tallyo.link: `GET /<site code>/<code>` answers a 302 to the link's target
 * (its destination with UTM and `_tl`) from two lookups, each held in isolate memory for
 * MEMO_MS (unknown codes too, so scans of made-up paths cost no KV read) and then read from KV
 * cached at the edge for a minute. It counts the click in the background, on a queue of its own
 * (tallyo-clicks): it never delays the redirect, and a failed send loses one click, never a visit.
 * A changed link reaches every isolate within KV's minute plus MEMO_MS.
 *
 * A click is counted unless it is a link preview or crawler (social apps fetch a link when it is
 * pasted), a prefetch, a HEAD, or the same browser's repeat within REPEAT_WINDOW_S (a cookie scoped
 * to the link's path). The visit itself is measured on the site, from the `_tl` it lands with.
 */
export interface LinkEnv {
  /** The KV namespace the app writes (links/edge.ts). */
  readonly EDGE_CONFIG: KVNamespace;
  readonly CLICKS: Queue<LinkClickMessage>;
}

export const REPEAT_WINDOW_S = 30 * 60;
const KV_CACHE_S = 60;
const MEMO_MS = 30_000;
/** Bounds the memo of one isolate; past it the oldest entries go first. */
const MEMO_MAX = 10_000;

const memo = new Map<string, { readonly value: unknown; readonly until: number }>();

async function lookup<T>(env: LinkEnv, key: string): Promise<T | null> {
  const now = Date.now();
  const known = memo.get(key);
  if (known && known.until > now) return known.value as T | null;
  const value = (await env.EDGE_CONFIG.get(key, { type: "json", cacheTtl: KV_CACHE_S })) as T | null;
  memo.delete(key);
  memo.set(key, { value, until: now + MEMO_MS });
  if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value!);
  return value;
}

/** Forgets memoized lookups; specs and nothing else. */
export function clearLinkMemo(): void {
  memo.clear();
}

/** Crawlers and the preview fetchers of social and messaging apps. */
export const NOT_A_PERSON =
  /bot\b|bot\/|crawler|spider|preview|facebookexternalhit|facebot|meta-externalagent|twitterbot|slackbot|linkedinbot|discordbot|telegrambot|whatsapp|skypeuripreview|line-poker|embedly|quora link preview|pinterest|redditbot|applebot|bingpreview|yahoo! slurp|headlesschrome|lighthouse|curl\/|wget\/|python-requests|go-http-client|node-fetch|axios\//i;

export const link = {
  async fetch(request: Request, env: LinkEnv, ctx: ExecutionContext): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter((part) => part !== "");
    if (parts.length === 0) return Response.redirect("https://gettallyo.com", 302);
    if (parts.length === 1 && parts[0] === "robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain" } });
    if (parts.length !== 2) return page(request, 404, "notFound");
    const siteCode = parts[0]!.toLowerCase();
    const code = parts[1]!.toLowerCase();
    const namespace = await lookup<LinkNamespace>(env, linkNamespaceKey(siteCode));
    if (!namespace) return page(request, 404, "notFound");
    const route = await lookup<LinkRoute>(env, linkRouteKey(namespace.siteId, code));
    if (!route) return page(request, 404, "notFound");
    if (route.blocked) return page(request, 451, "blocked");

    const cookie = `tl_${route.linkId}`;
    const repeat = (request.headers.get("cookie") ?? "").split(/;\s*/).some((pair) => pair.startsWith(`${cookie}=`));
    const counted = request.method === "GET" && !repeat && isPerson(request);
    if (counted) {
      ctx.waitUntil(
        env.CLICKS.send({ kind: "link_click", v: 1, chId: route.chId, linkId: route.linkId, timestamp: new Date().toISOString() }).catch((error: unknown) =>
          console.error(JSON.stringify({ event: "click_send_failed", link: route.linkId, error: String(error) })),
        ),
      );
    }
    const headers = new Headers({ location: route.target, "cache-control": "no-store", "x-robots-tag": "noindex" });
    if (counted) headers.append("set-cookie", `${cookie}=1; Max-Age=${REPEAT_WINDOW_S}; Path=/${siteCode}/${code}; Secure; HttpOnly; SameSite=Lax`);
    return new Response(null, { status: 302, headers });
  },
};

export function isPerson(request: Request): boolean {
  const purpose = `${request.headers.get("sec-purpose") ?? ""} ${request.headers.get("purpose") ?? ""} ${request.headers.get("x-purpose") ?? ""}`.toLowerCase();
  if (purpose.includes("prefetch") || purpose.includes("preview")) return false;
  const agent = request.headers.get("user-agent") ?? "";
  return agent !== "" && !NOT_A_PERSON.test(agent);
}

const pages = defineMessages({
  "zh-TW": {
    notFoundTitle: "找不到這個連結",
    notFoundBody: "這個連結不存在，或網址打錯了。請向分享連結的人確認。",
    blockedTitle: "這個連結已停用",
    blockedBody: "這個連結的目的地被列為不安全的網站，為了保護你，Tallyo 已停止轉址。",
  },
  en: {
    notFoundTitle: "Link not found",
    notFoundBody: "This link doesn't exist, or the address was mistyped. Please check with whoever shared it.",
    blockedTitle: "This link is disabled",
    blockedBody: "This link's destination is listed as unsafe, so Tallyo stopped redirecting to protect you.",
  },
});

/** A visitor of a customer's link reads it in the language their browser asks for. */
function page(request: Request, status: number, which: "notFound" | "blocked"): Response {
  const locale = requestLocale(request);
  const t = pages.in(locale);
  const text = { title: t(`${which}Title`), body: t(`${which}Body`) };
  const html = `<!doctype html><html lang="${HTML_LANG[locale]}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${text.title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#FAFAF8;color:#1C1B19;font:15px/1.6 system-ui,-apple-system,"Noto Sans TC",sans-serif}main{max-width:360px;padding:24px;text-align:center}h1{margin:0 0 8px;font-size:19px;font-weight:600}p{margin:0;color:#6B6860}</style>
</head><body><main><h1>${text.title}</h1><p>${text.body}</p></main></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", vary: "Accept-Language" } });
}
