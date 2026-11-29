import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { type EdgeCache, handleDemoApi } from "../website/src/lib/demo-proxy.js";

const ENV = { APP_ORIGIN: "https://app.test", DEMO_TOKEN: "tly_live_demo_spec" };
const URL_OF = (name: string) => `https://site.test/demo/api/actions/${name}`;

let upstream: { url: string; authorization: string | null; body: string }[];
let cache: EdgeCache;

beforeEach(() => {
  upstream = [];
  const stored = new Map<string, Response>();
  cache = {
    match: async (request) => stored.get(request.url)?.clone(),
    put: async (request, response) => void stored.set(request.url, response),
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    upstream.push({ url, authorization: new Headers(init.headers).get("authorization"), body: String(init.body) });
    return Response.json({ data: { calls: upstream.length }, tags: [] });
  });
});

afterEach(() => vi.unstubAllGlobals());

const call = (name: string, body: unknown, origin = ENV.APP_ORIGIN) =>
  new Request(URL_OF(name), { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) });

test("one read reaches the app once, whoever asks it", async () => {
  const first = await handleDemoApi(call("query", { siteId: "site_x", range: { last: "30d" } }), ENV, { cache });
  const second = await handleDemoApi(call("query", { siteId: "site_x", range: { last: "30d" } }), ENV, { cache });
  expect(await first.json()).toEqual({ data: { calls: 1 }, tags: [] });
  expect(await second.json()).toEqual({ data: { calls: 1 }, tags: [] });
  expect(upstream).toEqual([{ url: "https://app.test/_parlor/actions/query", authorization: "Bearer tly_live_demo_spec", body: '{"siteId":"site_x","range":{"last":"30d"}}' }]);
  expect(second.headers.get("access-control-allow-origin")).toBe(ENV.APP_ORIGIN);
  expect(second.headers.get("cache-control")).toBeNull();
});

test("each language's store is asked with its own token and cached apart, and the path without one is zh-TW's", async () => {
  const at = (path: string) => handleDemoApi(new Request(`https://site.test/demo/api/${path}`, { method: "POST", headers: { origin: ENV.APP_ORIGIN }, body: "{}" }), ENV, { cache });
  await at("zh-CN/actions/listMyOrgs");
  await at("en/actions/listMyOrgs");
  await at("actions/listMyOrgs");
  await at("zh-TW/actions/listMyOrgs");
  await at("zh-CN/actions/listMyOrgs");
  expect(upstream.map((request) => request.authorization)).toEqual(["Bearer tly_live_demo_spec_zhcn", "Bearer tly_live_demo_spec_en", "Bearer tly_live_demo_spec"]);
  expect((await at("fr/actions/listMyOrgs")).status).toBe(404);
});

test("a different read goes through", async () => {
  await handleDemoApi(call("query", { range: { last: "7d" } }), ENV, { cache });
  await handleDemoApi(call("query", { range: { last: "30d" } }), ENV, { cache });
  expect(upstream).toHaveLength(2);
});

test("refuses actions outside the demo's list without asking the app", async () => {
  const response = await handleDemoApi(call("createSite", { name: "x" }), ENV, { cache });
  expect(response.status).toBe(404);
  expect(upstream).toHaveLength(0);
});

test("rate limits only what misses the cache", async () => {
  await handleDemoApi(call("listSites", {}), ENV, { cache });
  const refused = await handleDemoApi(call("listGoals", { siteId: "site_x" }), ENV, { cache, allow: async () => false });
  const cached = await handleDemoApi(call("listSites", {}), ENV, { cache, allow: async () => false });
  expect(refused.status).toBe(429);
  expect(cached.status).toBe(200);
  expect(upstream).toHaveLength(1);
});

test("answers preflight for the app, and no other origin", async () => {
  const preflight = (origin: string) => new Request(URL_OF("query"), { method: "OPTIONS", headers: { origin, "access-control-request-headers": "content-type,x-parlor-client" } });
  const app = await handleDemoApi(preflight(ENV.APP_ORIGIN), ENV);
  expect(app.status).toBe(204);
  expect(app.headers.get("access-control-allow-origin")).toBe(ENV.APP_ORIGIN);
  expect(app.headers.get("access-control-allow-headers")).toBe("content-type,x-parlor-client");
  const other = await handleDemoApi(preflight("https://evil.test"), ENV);
  expect(other.headers.get("access-control-allow-origin")).toBeNull();
});

test("keeps the app's failures out of the cache", async () => {
  let calls = 0;
  vi.stubGlobal("fetch", async () => (calls++, Response.json({ error: { code: "internal", message: "down" } }, { status: 500 })));
  await handleDemoApi(call("listSites", {}), ENV, { cache });
  const again = await handleDemoApi(call("listSites", {}), ENV, { cache });
  expect(again.status).toBe(500);
  expect(calls).toBe(2);
});

test("passes on a stale snapshot without sharing it, so the next visitor gets the recomputed one", async () => {
  let calls = 0;
  vi.stubGlobal("fetch", async () => (calls++, Response.json({ data: { totals: { visitors: calls }, refreshing: calls === 1 }, tags: [] })));
  const stale = await handleDemoApi(call("query", { range: { last: "30d" } }), ENV, { cache });
  const fresh = await handleDemoApi(call("query", { range: { last: "30d" } }), ENV, { cache });
  const shared = await handleDemoApi(call("query", { range: { last: "30d" } }), ENV, { cache });
  expect((await stale.json()).data.refreshing).toBe(true);
  expect((await fresh.json()).data.totals.visitors).toBe(2);
  expect((await shared.json()).data.totals.visitors).toBe(2);
  expect(calls).toBe(2);
});
