/**
 * `gettallyo.com/s/<id>`: a widget shared to social media (分享與嵌入). Link previews (Threads, LINE,
 * Facebook, X) read the page's Open Graph tags, whose image is the card the owner shared; a person
 * sees the card, a link to the site, and one to make their own with Tallyo. A share link never
 * changes, so the page and its image are kept at the edge for a day and only a miss reaches the
 * app, with EMBED_TOKEN.
 */
export interface SharePageEnv {
  readonly APP_ORIGIN: string;
  readonly EMBED_TOKEN?: string | undefined;
}

export interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

interface ShareMeta {
  readonly id: string;
  readonly site: { readonly name: string; readonly domain: string };
  readonly createdAt: string;
}

const PAGE = /^\/s\/(shr_[A-Za-z0-9]{6,32})(\/image)?$/;
const TTL_SECONDS = 86_400;

export function sharePath(url: URL): { readonly id: string; readonly image: boolean } | null {
  const match = PAGE.exec(url.pathname);
  return match ? { id: match[1]!, image: match[2] !== undefined } : null;
}

function escape(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

function chinese(request: Request): boolean {
  return /^zh|,\s*zh/i.test(request.headers.get("accept-language") ?? "zh");
}

export function sharePageHtml(meta: ShareMeta, origin: string, zh: boolean): string {
  const title = zh ? `${meta.site.name} 的即時數據` : `${meta.site.name}, live`;
  const description = zh ? `${meta.site.name}（${meta.site.domain}）用 Tallyo 分享的網站數據。` : `Website numbers ${meta.site.name} (${meta.site.domain}) shared with Tallyo.`;
  const image = `${origin}/s/${meta.id}/image`;
  const visit = zh ? `前往 ${meta.site.domain}` : `Visit ${meta.site.domain}`;
  const own = zh ? "用 Tallyo 做一個你自己的" : "Make your own with Tallyo";
  return `<!doctype html><html lang="${zh ? "zh-Hant-TW" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)}</title><meta name="description" content="${escape(description)}"><meta name="robots" content="noindex">
<meta property="og:type" content="website"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="${escape(image)}"><meta property="og:image:width" content="1080"><meta property="og:image:height" content="1080"><meta property="og:url" content="${escape(`${origin}/s/${meta.id}`)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${escape(image)}">
<style>
*{box-sizing:border-box;margin:0}body{min-height:100vh;display:grid;place-items:center;padding:32px 20px;background:#FAFAF8;color:#1C1B19;font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans TC","PingFang TC",sans-serif}
main{width:min(100%,520px);display:grid;gap:20px;justify-items:center;text-align:center}
img{width:100%;height:auto;border-radius:16px;box-shadow:0 0 0 1px rgba(28,27,25,.08),0 18px 40px -18px rgba(28,27,25,.35)}
.links{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}
a{display:inline-flex;align-items:center;height:40px;padding:0 16px;border-radius:10px;font-weight:500;text-decoration:none}
.site{background:#1C1B19;color:#fff}.own{color:#2F6B55;box-shadow:inset 0 0 0 1px #CFE3D8;background:#EEF5F1}
</style></head><body><main>
<img src="${escape(image)}" alt="${escape(title)}" width="1080" height="1080">
<div class="links"><a class="site" href="https://${escape(meta.site.domain)}" rel="noopener">${escape(visit)}</a><a class="own" href="https://gettallyo.com/?utm_source=share&amp;utm_medium=social&amp;utm_campaign=${escape(encodeURIComponent(meta.site.domain))}">${escape(own)}</a></div>
</main></body></html>`;
}

export async function handleSharePage(
  request: Request,
  env: SharePageEnv,
  share: { readonly id: string; readonly image: boolean },
  cache: EdgeCache | undefined,
  waitUntil: (work: Promise<unknown>) => void,
): Promise<Response> {
  const zh = chinese(request);
  const key = new Request(`https://share-cache.internal/${share.id}${share.image ? "/image" : zh ? "/zh" : "/en"}`);
  const cached = await cache?.match(key);
  if (cached) return cached;
  if (!env.EMBED_TOKEN) return new Response(null, { status: 503 });
  const upstream = await fetch(`${env.APP_ORIGIN}/_parlor/tallyo/shares/${share.id}${share.image ? "/image" : ""}`, { headers: { authorization: `Bearer ${env.EMBED_TOKEN}` } });
  if (upstream.status === 404) return new Response(zh ? "找不到這個分享" : "Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  if (!upstream.ok) return new Response(null, { status: 502 });
  const response = share.image
    ? new Response(upstream.body, { headers: { "content-type": upstream.headers.get("content-type") ?? "image/png" } })
    : new Response(sharePageHtml((await upstream.json()) as ShareMeta, new URL(request.url).origin, zh), { headers: { "content-type": "text/html; charset=utf-8" } });
  response.headers.set("cache-control", `public, max-age=${share.image ? 31_536_000 : TTL_SECONDS}`);
  if (cache) waitUntil(cache.put(key, response.clone()));
  return response;
}
