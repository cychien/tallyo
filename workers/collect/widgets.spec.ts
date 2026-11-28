import { afterEach, describe, expect, test, vi } from "vitest";

import { type EdgeCache, type RateLimit, serveWidget, type WidgetEnv } from "./widgets.js";

function memoryCache(): EdgeCache & { readonly keys: string[] } {
  const store = new Map<string, Response>();
  return {
    keys: [] as string[],
    async match(request) {
      return store.get(request.url)?.clone();
    },
    async put(request, response) {
      this.keys.push(request.url);
      store.set(request.url, response.clone());
    },
  };
}

const ID = "emb_AbCdEf123456";

function kv(entries: Record<string, unknown>): WidgetEnv["EDGE_CONFIG"] {
  return { get: (async (key: string) => (key in entries ? entries[key] : null)) as unknown as WidgetEnv["EDGE_CONFIG"]["get"] };
}

function env(overrides: Partial<WidgetEnv> = {}): WidgetEnv {
  return { APP_ORIGIN: "https://app.test", EMBED_TOKEN: "secret", EDGE_CONFIG: kv({ [`emb:${ID}`]: { v: 1, accent: "#2F6B55" } }), ...overrides };
}

afterEach(() => vi.unstubAllGlobals());

async function call(url: string, cache: EdgeCache, settings: WidgetEnv = env(), ip = "1.1.1.1"): Promise<Response> {
  const pending: Promise<unknown>[] = [];
  const response = await serveWidget(new Request(url, { headers: { "cf-connecting-ip": ip } }), settings, cache, (work) => pending.push(work));
  await Promise.all(pending);
  return response;
}

describe("serveWidget", () => {
  test("a miss asks the app once with the token; the next visitor gets the shared answer, open to any origin", async () => {
    const upstream = vi.fn(async () => new Response('{"kind":"heatmap","accent":"#2F6B55"}', { headers: { "x-tallyo-ttl": "3600" } }));
    vi.stubGlobal("fetch", upstream);
    const cache = memoryCache();
    const first = await call(`https://t.test/w/${ID}?path=/a`, cache);
    const second = await call(`https://t.test/w/${ID}?path=/b`, cache);
    expect(await first.json()).toEqual({ kind: "heatmap", accent: "#2F6B55" });
    expect(await second.json()).toEqual({ kind: "heatmap", accent: "#2F6B55" });
    expect(second.headers.get("access-control-allow-origin")).toBe("*");
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(upstream.mock.calls[0]).toEqual([`https://app.test/_parlor/tallyo/embeds/${ID}?path=%2Fa`, { headers: { authorization: "Bearer secret" } }]);
    expect(cache.keys).toEqual([`https://widget-cache.internal/${ID}`]);
  });

  test("answers with and without the Tallyo mark are cached apart, so a plan change is not answered from the other plan's cache", async () => {
    const upstream = vi.fn(async () => new Response('{"kind":"heatmap","mark":true}', { headers: { "x-tallyo-ttl": "3600" } }));
    vi.stubGlobal("fetch", upstream);
    const cache = memoryCache();
    await call(`https://t.test/w/${ID}`, cache, env({ EDGE_CONFIG: kv({ [`emb:${ID}`]: { v: 1, accent: "#2F6B55", mark: true } }) }));
    upstream.mockImplementation(async () => new Response('{"kind":"heatmap","mark":false}', { headers: { "x-tallyo-ttl": "3600" } }));
    const paid = env({ EDGE_CONFIG: kv({ [`emb:${ID}`]: { v: 1, accent: "#2F6B55", mark: false } }) });
    expect(await (await call(`https://t.test/w/${ID}`, cache, paid)).json()).toMatchObject({ mark: false });
    expect(await (await call(`https://t.test/w/${ID}`, cache, paid)).json()).toMatchObject({ mark: false });
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(cache.keys).toEqual([`https://widget-cache.internal/${ID}`, `https://widget-cache.internal/${ID}/unmarked`]);
  });

  test("a cached answer is drawn in the accent the KV holds now, not the one it was cached with", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"kind":"pulse","accent":"#2F6B55"}', { headers: { "x-tallyo-ttl": "60" } })));
    const cache = memoryCache();
    await call(`https://t.test/w/${ID}`, cache);
    const recolored = env({ EDGE_CONFIG: kv({ [`emb:${ID}`]: { v: 1, accent: "#8A5A3B" } }) });
    expect(await (await call(`https://t.test/w/${ID}`, cache, recolored)).json()).toEqual({ kind: "pulse", accent: "#8A5A3B" });
  });

  test("an answer that differs by page is kept per page", async () => {
    let count = 0;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(`{"visitors":${++count}}`, { headers: { "x-tallyo-ttl": "30", "x-tallyo-vary-path": "1" } })));
    const cache = memoryCache();
    expect(await (await call(`https://t.test/w/${ID}?path=/a`, cache)).json()).toMatchObject({ visitors: 1 });
    expect(await (await call(`https://t.test/w/${ID}?path=/b`, cache)).json()).toMatchObject({ visitors: 2 });
    expect(await (await call(`https://t.test/w/${ID}?path=/a`, cache)).json()).toMatchObject({ visitors: 1 });
  });

  test("an id the app never published, or a malformed one, is answered at the edge", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    expect((await call("https://t.test/w/emb_Unpublished01", memoryCache())).status).toBe(404);
    expect((await call("https://t.test/w/../../admin", memoryCache())).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });

  test("only misses are rate limited: a cached answer still flows when the limit is spent", async () => {
    const upstream = vi.fn(async () => new Response('{"visitors":3}', { headers: { "x-tallyo-ttl": "30", "x-tallyo-vary-path": "1" } }));
    vi.stubGlobal("fetch", upstream);
    let left = 1;
    const limit: RateLimit = { limit: async () => ({ success: left-- > 0 }) };
    const settings = env({ WIDGET_VISITOR_LIMIT: limit });
    const cache = memoryCache();
    expect((await call(`https://t.test/w/${ID}?path=/a`, cache, settings)).status).toBe(200);
    const refused = await call(`https://t.test/w/${ID}?path=/crafted-1`, cache, settings);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("60");
    expect((await call(`https://t.test/w/${ID}?path=/a`, cache, settings)).status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(1);
  });
});
