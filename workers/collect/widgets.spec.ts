import { afterEach, describe, expect, test, vi } from "vitest";

import { type EdgeCache, serveWidget } from "./widgets.js";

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

const env = { APP_ORIGIN: "https://app.test", EMBED_TOKEN: "secret" };
const ID = "emb_AbCdEf123456";

afterEach(() => vi.unstubAllGlobals());

async function call(url: string, cache: EdgeCache): Promise<Response> {
  const pending: Promise<unknown>[] = [];
  const response = await serveWidget(new Request(url), env, cache, (work) => pending.push(work));
  await Promise.all(pending);
  return response;
}

describe("serveWidget", () => {
  test("a miss asks the app once with the token; the next visitor gets the shared answer, open to any origin", async () => {
    const upstream = vi.fn(async () => new Response('{"kind":"heatmap"}', { headers: { "content-type": "application/json", "x-tallyo-ttl": "3600" } }));
    vi.stubGlobal("fetch", upstream);
    const cache = memoryCache();
    const first = await call(`https://t.test/w/${ID}?path=/a`, cache);
    const second = await call(`https://t.test/w/${ID}?path=/b`, cache);
    expect(await first.text()).toBe('{"kind":"heatmap"}');
    expect(await second.text()).toBe('{"kind":"heatmap"}');
    expect(second.headers.get("access-control-allow-origin")).toBe("*");
    expect(second.headers.get("x-tallyo-ttl")).toBeNull();
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(upstream.mock.calls[0]).toEqual([`https://app.test/_parlor/tallyo/embeds/${ID}?path=%2Fa`, { headers: { authorization: "Bearer secret" } }]);
    expect(cache.keys).toEqual([`https://widget-cache.internal/${ID}`]);
  });

  test("an answer that differs by page is kept per page", async () => {
    let count = 0;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(`{"visitors":${++count}}`, { headers: { "x-tallyo-ttl": "30", "x-tallyo-vary-path": "1" } })));
    const cache = memoryCache();
    expect(await (await call(`https://t.test/w/${ID}?path=/a`, cache)).text()).toBe('{"visitors":1}');
    expect(await (await call(`https://t.test/w/${ID}?path=/b`, cache)).text()).toBe('{"visitors":2}');
    expect(await (await call(`https://t.test/w/${ID}?path=/a`, cache)).text()).toBe('{"visitors":1}');
  });

  test("a malformed id never reaches the app", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    expect((await call("https://t.test/w/../../admin", memoryCache())).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });
});
