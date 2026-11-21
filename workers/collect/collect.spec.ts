import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { EdgeSiteConfig, IngestEnvelope } from "../../ingest/index.js";
import { clearSiteConfigMemo, collect, COOKIE_HEADER, type CollectEnv } from "./collect.js";

const SECRET = "s".repeat(40);
const SECRET_HASH = "3923fb8348df77529b04f6f536b8204856d0501d031063de795c57ad693b288f";

const CONFIG: EdgeSiteConfig = {
  v: 1,
  chId: 9,
  currency: "TWD",
  collecting: true,
  excludedIps: ["203.0.113.0/24"],
  excludedHostnames: [],
  unwantedReferrers: [],
  ingestSecretHashes: [SECRET_HASH],
};

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const IP = "1.160.10.20";

function env(options: { configs?: Record<string, EdgeSiteConfig>; send?: (body: IngestEnvelope) => Promise<void> } = {}) {
  const sent: IngestEnvelope[] = [];
  const configs = options.configs ?? { "site:pk_abcdef": CONFIG };
  const value: CollectEnv = {
    EDGE_CONFIG: { get: async (key) => configs[key] ?? null },
    EVENTS: {
      send: async (body) => {
        if (options.send) await options.send(body);
        sent.push(body);
      },
    },
  };
  return { env: value, sent };
}

const waits: Promise<unknown>[] = [];
const ctx: ExecutionContext = { waitUntil: (promise) => void waits.push(promise), passThroughOnException: () => {} };

function browserRequest(body: unknown, headers: Record<string, string> = {}, ip = IP): Request {
  const request = new Request("https://t.tallyo.app/e", {
    method: "POST",
    headers: { "content-type": "text/plain", "user-agent": CHROME, "cf-connecting-ip": ip, ...headers },
    body: JSON.stringify(body),
  });
  return Object.assign(request, { cf: { asn: 3462, country: "TW", regionCode: "TPE", city: "Taipei", colo: "TPE" } });
}

const NOW = Date.now();
const payload = (overrides: Record<string, unknown> = {}) => ({
  v: 1,
  site: "pk_abcdef",
  now: NOW,
  events: [
    {
      id: "0190f1c2-0000-7000-8000-000000000001",
      ts: NOW - 1000,
      name: "$pageview",
      url: "https://shop.example.com/pricing?gclid=abc",
      distinct_id: "anon-1",
      session_id: "0190f1c2-0000-7000-8000-0000000000aa",
      session_entry: true,
      entry: { referrer: "https://www.google.com.tw/", landing: "/pricing?gclid=abc" },
      ...overrides,
    },
  ],
});

beforeEach(() => clearSiteConfigMemo());
afterEach(() => vi.useRealTimers());

async function settle<T>(promise: Promise<T>): Promise<T> {
  let done = false;
  void promise.finally(() => (done = true));
  while (!done) await vi.advanceTimersByTimeAsync(10);
  return promise;
}

describe("POST /e", () => {
  test("a send confirmed before the deadline answers 204 with the envelope classified and geo-stamped, and no IP in it", async () => {
    const { env: e, sent } = env();
    const response = await collect.fetch(browserRequest(payload()), e, ctx);
    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      v: 1,
      site: { chId: 9, currency: "TWD" },
      source: "browser",
      geo: { country: "TW", region: "TW-TPE", city: "Taipei" },
      events: [{ kind: "track", eventId: "0190f1c2-0000-7000-8000-000000000001", session: { channel: "Paid Search", referrerDomain: "google.com.tw", landingPage: "/pricing" } }],
    });
    expect(JSON.stringify(sent)).not.toContain(IP);
  });

  test.each([
    ["LINE on iOS", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.19.1", "line.me"],
    [
      "LINE on Android",
      "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/128.0.6613.127 Mobile Safari/537.36 Line/14.15.1/IAB",
      "line.me",
    ],
    ["Facebook on iOS", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.40.104;FBBV/625440155;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBCR/;FBID/phone;FBLC/zh_TW;FBOP/5]", "facebook.com"],
    [
      "Instagram on iOS",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 337.0.3.23.54 (iPhone15,2; iOS 17_5; zh_TW; zh-Hant; scale=3.00; 1179x2556; 619546838)",
      "instagram.com",
    ],
  ])("D52 a visit opened in %s with no referrer is stamped as that app's Organic Social", async (_, userAgent, domain) => {
    const { env: e, sent } = env();
    const untagged = payload({ url: "https://shop.example.com/pricing", entry: { referrer: "", landing: "/pricing" } });
    const response = await collect.fetch(browserRequest(untagged, { "user-agent": userAgent }), e, ctx);
    expect(response.status).toBe(204);
    expect(sent[0]?.events).toMatchObject([{ session: { channel: "Organic Social", referrerDomain: domain } }]);
  });

  test("a visit's session carries the browser, OS and device class its user agent names", async () => {
    const { env: e, sent } = env();
    const userAgent = "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36";
    const response = await collect.fetch(browserRequest(payload(), { "user-agent": userAgent }), e, ctx);
    expect(response.status).toBe(204);
    expect(sent[0]?.events).toMatchObject([{ session: { client: { browser: "Samsung Internet", os: "Android", device: "Mobile" } } }]);
  });

  test("a send still pending at the deadline answers 204 and keeps retrying in waitUntil until the queue takes it", async () => {
    vi.useFakeTimers();
    let attempts = 0;
    const { env: e, sent } = env({
      send: async () => {
        attempts += 1;
        if (attempts < 3) throw new Error("queue slow");
      },
    });
    waits.length = 0;
    const response = await settle(collect.fetch(browserRequest(payload()), e, ctx));
    expect(response.status).toBe(204);
    expect(sent).toEqual([]);
    await settle(Promise.all(waits));
    expect(attempts).toBe(3);
    expect(sent).toHaveLength(1);
  });

  test("A17/A18 a screened-out request answers 204 and enqueues nothing: bot, excluded IP, unknown site, stopped collection", async () => {
    const cases: [Request, Record<string, EdgeSiteConfig>][] = [
      [browserRequest(payload(), { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" }), { "site:pk_abcdef": CONFIG }],
      [browserRequest(payload(), {}, "203.0.113.50"), { "site:pk_abcdef": CONFIG }],
      [browserRequest(payload()), {}],
      [browserRequest(payload()), { "site:pk_abcdef": { ...CONFIG, collecting: false } }],
    ];
    for (const [request, configs] of cases) {
      clearSiteConfigMemo();
      const { env: e, sent } = env({ configs });
      expect((await collect.fetch(request, e, ctx)).status).toBe(204);
      expect(sent).toEqual([]);
    }
  });

  test("an invalid payload answers 400", async () => {
    const { env: e, sent } = env();
    expect((await collect.fetch(browserRequest({ v: 1, site: "pk_abcdef" }), e, ctx)).status).toBe(400);
    expect((await collect.fetch(browserRequest(payload({ name: "$secret" })), e, ctx)).status).toBe(400);
    expect(sent).toEqual([]);
  });

  test("D43 through the same-origin proxy with the cookie opted in, the response sets tly_id to the anonymous id", async () => {
    const { env: e } = env();
    const response = await collect.fetch(browserRequest(payload(), { [COOKIE_HEADER]: "anon-1aBcDeF" }), e, ctx);
    expect(response.headers.get("set-cookie")).toBe("tly_id=anon-1aBcDeF; Max-Age=34560000; Path=/; SameSite=Lax; Secure");
  });
});

function serverRequest(body: unknown, key = `sk_pk_abcdef_${SECRET}`): Request {
  return new Request("https://t.tallyo.app/v1/events", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /v1/events", () => {
  test("a valid key gets 202 with per-event rejections; the accepted events are durable before the answer", async () => {
    const { env: e, sent } = env();
    const response = await collect.fetch(
      serverRequest({
        events: [
          { name: "purchase", distinct_id: "user_42", revenue: { order_id: "A-1001", amount: 1990, currency: "TWD" }, properties: { email: "Buyer@Example.com" } },
          { name: "purchase", distinct_id: "user_43", timestamp: "2020-01-01T00:00:00+08:00" },
          { name: "$identify", distinct_id: "user_44" },
        ],
      }),
      e,
      ctx,
    );
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({
      accepted: 1,
      rejected: [
        { index: 1, reason: "timestamp_out_of_range" },
        { index: 2, reason: "identify_needs_anon_id" },
      ],
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.events[0]).toMatchObject({
      kind: "track",
      distinctId: "user_42",
      session: { inherit: true },
      properties: {},
      emailKey: "em_6a6c26195c3682faa816966af789717c3bfa834eee6c599d667d2b3429c27cfd",
      revenue: { orderId: "A-1001", amount: 1990, currency: "TWD" },
    });
  });

  test("a bad or unknown key answers 401; bad JSON 400; stopped collection rejects every event", async () => {
    const { env: e } = env();
    expect((await collect.fetch(serverRequest({ events: [] }, `sk_pk_abcdef_${"x".repeat(40)}`), e, ctx)).status).toBe(401);
    expect((await collect.fetch(serverRequest({ events: [] }, "nope"), e, ctx)).status).toBe(401);
    const bad = new Request("https://t.tallyo.app/v1/events", { method: "POST", headers: { authorization: `Bearer sk_pk_abcdef_${SECRET}` }, body: "{" });
    expect((await collect.fetch(bad, e, ctx)).status).toBe(400);
    clearSiteConfigMemo();
    const stopped = env({ configs: { "site:pk_abcdef": { ...CONFIG, collecting: false } } });
    const response = await collect.fetch(serverRequest({ events: [{ name: "signup", distinct_id: "u" }] }), stopped.env, ctx);
    expect(await response.json()).toEqual({ accepted: 0, rejected: [{ index: 0, reason: "collection_stopped" }] });
    expect(stopped.sent).toEqual([]);
  });

  test("a queue that stays down answers 503 so the caller retries with the same event_id", async () => {
    vi.useFakeTimers();
    const { env: e } = env({ send: () => Promise.reject(new Error("down")) });
    const answer = collect.fetch(serverRequest({ events: [{ name: "signup", distinct_id: "u", event_id: "0190f1c2-0000-7000-8000-000000000009" }] }), e, ctx);
    expect((await settle(answer)).status).toBe(503);
  });
});

describe("page rules", () => {
  const RULED: EdgeSiteConfig = { ...CONFIG, excludedIps: [], excludedPaths: ["/account/*"], trackedPaths: [] };
  const pageview = (id: string, url: string, name = "$pageview") => ({ ...payload().events[0], id, url, name });

  test("pageviews of an excluded page are dropped before the queue; a custom event on it still counts", async () => {
    const { env: e, sent } = env({ configs: { "site:pk_abcdef": RULED } });
    const body = {
      ...payload(),
      events: [
        pageview("0190f1c2-0000-7000-8000-000000000011", "https://shop.example.com/account/orders"),
        pageview("0190f1c2-0000-7000-8000-000000000012", "https://shop.example.com/account/orders", "purchase"),
        pageview("0190f1c2-0000-7000-8000-000000000013", "https://shop.example.com/pricing"),
      ],
    };
    expect((await collect.fetch(browserRequest(body), e, ctx)).status).toBe(204);
    expect(sent[0]!.events.map((event) => (event.kind === "track" ? `${event.name} ${event.path}` : event.kind))).toEqual([
      "purchase /account/orders",
      "$pageview /pricing",
    ]);
  });

  test("with a tracked list only its pages count, and a request left with nothing is answered without a queue send", async () => {
    clearSiteConfigMemo();
    const { env: e, sent } = env({ configs: { "site:pk_abcdef": { ...RULED, excludedPaths: [], trackedPaths: ["/", "/blog/*"] } } });
    const only = { ...payload(), events: [pageview("0190f1c2-0000-7000-8000-000000000021", "https://shop.example.com/dashboard")] };
    expect((await collect.fetch(browserRequest(only), e, ctx)).status).toBe(204);
    expect(sent).toEqual([]);
    const blog = { ...payload(), events: [pageview("0190f1c2-0000-7000-8000-000000000022", "https://shop.example.com/blog/hello")] };
    await collect.fetch(browserRequest(blog), e, ctx);
    expect(sent).toHaveLength(1);
  });

  test("a server pageview of an excluded page is rejected by index, so the developer sees why", async () => {
    clearSiteConfigMemo();
    const { env: e, sent } = env({ configs: { "site:pk_abcdef": RULED } });
    const response = await collect.fetch(
      serverRequest({
        events: [
          { name: "$pageview", distinct_id: "u", url: "https://shop.example.com/account/orders" },
          { name: "purchase", distinct_id: "u", url: "https://shop.example.com/account/orders" },
        ],
      }),
      e,
      ctx,
    );
    expect(await response.json()).toEqual({ accepted: 1, rejected: [{ index: 0, reason: "excluded_path" }] });
    expect(sent[0]!.events).toMatchObject([{ kind: "track", name: "purchase" }]);
  });

  test("a config written before page rules existed counts every page", async () => {
    clearSiteConfigMemo();
    const { env: e, sent } = env();
    await collect.fetch(browserRequest(payload({ url: "https://shop.example.com/account/orders" })), e, ctx);
    expect(sent).toHaveLength(1);
  });
});

