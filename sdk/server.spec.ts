import { beforeEach, describe, expect, test } from "vitest";

import type { EdgeSiteConfig, IngestEnvelope } from "../ingest/index.js";
import { serverPayloadSchema } from "../ingest/wire.js";
import { clearSiteConfigMemo, collect, type CollectEnv } from "../workers/collect/collect.js";
import { createTallyo, type TallyoError } from "./server.js";

const SECRET = "s".repeat(40);
const KEY = `sk_pk_abcdef_${SECRET}`;
const ANON = "0190f1c2-aaaa-7000-8000-000000000001";
const SESSION = "0190f1c2-bbbb-7000-8000-000000000002";

const CONFIG: EdgeSiteConfig = {
  v: 1,
  chId: 9,
  currency: "TWD",
  collecting: true,
  excludedIps: [],
  excludedHostnames: [],
  unwantedReferrers: [],
  ingestSecretHashes: ["3923fb8348df77529b04f6f536b8204856d0501d031063de795c57ad693b288f"],
};

let queued: IngestEnvelope[];
let bodies: unknown[];
let answers: (number | Error)[];

/** The real collect Worker behind `fetch`, unless a test scripts its answers. */
const collector: typeof fetch = async (input, init) => {
  bodies.push(JSON.parse(String(init?.body)));
  const scripted = answers.shift();
  if (scripted instanceof Error) throw scripted;
  if (scripted !== undefined) return Response.json({ error: "scripted" }, { status: scripted });
  const env: CollectEnv = {
    EDGE_CONFIG: { get: async (key: string) => (key === "site:pk_abcdef" ? CONFIG : null) } as unknown as KVNamespace,
    EVENTS: { send: async (body: IngestEnvelope) => void queued.push(body) } as unknown as Queue<IngestEnvelope>,
  };
  const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
  return collect.fetch(new Request(String(input), init), env, ctx);
};

const errors: TallyoError[] = [];
const client = (key: string | undefined) =>
  createTallyo({ key, endpoint: "https://t.tallyo.app/", fetch: collector, retryDelaysMs: [0, 0], onError: (error) => void errors.push(error) });

beforeEach(() => {
  queued = [];
  bodies = [];
  answers = [];
  errors.length = 0;
  clearSiteConfigMemo();
});

describe("track", () => {
  test("an event with the visitor's browser links the browser to the user first, then lands in the browser's session", async () => {
    const tallyo = client(KEY);
    const browser = tallyo.browser(new Request("https://app.example.com/sign-up", { headers: { cookie: `theme=dark; tly_pk_abcdef=${ANON}.${SESSION}` } }));
    expect(browser).toEqual({ anonId: ANON, sessionId: SESSION });

    const result = await tallyo.track({ event: "sign_up", distinctId: "user_42", browser, properties: { method: "google" } });

    expect(result).toEqual({ ok: true, accepted: 2, rejected: [] });
    expect(serverPayloadSchema.safeParse(bodies[0]).success).toBe(true);
    expect(queued[0]!.events).toMatchObject([
      { kind: "identify", anonId: ANON, userId: "user_42" },
      { kind: "track", name: "sign_up", distinctId: "user_42", anonId: ANON, session: { inherit: true, sessionId: SESSION }, properties: { method: "google" } },
    ]);
  });

  test("without a browser it sends the event alone, and revenue rides on purchase with an upper-case currency", async () => {
    const tallyo = client(KEY);
    await tallyo.track({ event: "plan_renewed", distinctId: "user_42" });
    await tallyo.revenue({ distinctId: "user_42", orderId: "A-1001", amount: 1990, currency: "twd" });
    expect(queued.map((envelope) => envelope.events)).toMatchObject([
      [{ kind: "track", name: "plan_renewed", session: { inherit: true } }],
      [{ kind: "track", name: "purchase", revenue: { orderId: "A-1001", amount: 1990, currency: "TWD" } }],
    ]);
  });

  test("a 503 or a network failure is retried with the same event ids; a bad key is reported once and not retried", async () => {
    answers = [503, new Error("socket hang up")];
    const tallyo = client(KEY);
    expect(await tallyo.track({ event: "sign_up", distinctId: "user_42" })).toMatchObject({ ok: true, accepted: 1 });
    expect(bodies).toHaveLength(3);
    const ids = bodies.map((body) => (body as { events: { event_id: string }[] }).events[0]!.event_id);
    expect(new Set(ids).size).toBe(1);
    expect(errors).toEqual([]);

    bodies = [];
    const wrong = client(`sk_pk_abcdef_${"x".repeat(40)}`);
    expect(await wrong.track({ event: "sign_up", distinctId: "user_42" })).toEqual({ ok: false, accepted: 0, rejected: [] });
    expect(bodies).toHaveLength(1);
    expect(errors.map((error) => error.status)).toEqual([401]);
  });

  test("events the collector rejects come back by index", async () => {
    const result = await client(KEY).track({ event: "sign_up", distinctId: "user_42", timestamp: new Date("2020-01-01T00:00:00Z") });
    expect(result).toEqual({ ok: false, accepted: 0, rejected: [{ index: 0, reason: "timestamp_out_of_range" }] });
    expect(errors).toHaveLength(1);
  });
});

describe("without a key", () => {
  test("nothing is sent and nothing fails, so development runs without one", async () => {
    const tallyo = client(undefined);
    expect(tallyo.enabled).toBe(false);
    expect(tallyo.site).toBeUndefined();
    expect(await tallyo.track({ event: "sign_up", distinctId: "user_42" })).toEqual({ ok: true, accepted: 0, rejected: [] });
    expect(tallyo.browser(`tly_pk_abcdef=${ANON}.${SESSION}`)).toEqual({});
    expect(bodies).toEqual([]);
  });

  test("a public key in place of the server key is reported and disables sending", () => {
    expect(client("pk_abcdef").enabled).toBe(false);
    expect(errors).toHaveLength(1);
  });
});

describe("browser", () => {
  test("reads only a well-formed cookie of this site", () => {
    const tallyo = client(KEY);
    expect(tallyo.browser(`tly_pk_abcdef=${ANON}.`)).toEqual({ anonId: ANON });
    expect(tallyo.browser(`tly_pk_other=${ANON}.${SESSION}`)).toEqual({});
    expect(tallyo.browser(`tly_pk_abcdef=bad id.${SESSION}`)).toEqual({});
    expect(tallyo.browser(new Headers({ cookie: `tly_pk_abcdef=${ANON}.${SESSION}` }))).toEqual({ anonId: ANON, sessionId: SESSION });
    expect(tallyo.browser(null)).toEqual({});
  });

  test("identify links a browser to a user, and skips a browser that is already the user", async () => {
    const tallyo = client(KEY);
    await tallyo.identify({ userId: "user_42", anonId: ANON });
    await tallyo.identify({ userId: "user_42", anonId: "user_42" });
    expect(queued).toHaveLength(1);
    expect(queued[0]!.events).toMatchObject([{ kind: "identify", anonId: ANON, userId: "user_42" }]);
  });
});
