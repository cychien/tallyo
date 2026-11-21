import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import { analyticsClickHouse } from "../analytics/clickhouse.js";
import { listVisitors } from "../analytics/visitors.js";
import { publishChanged } from "../edge/index.js";
import type { IngestEnvelope } from "../ingest/index.js";
import { platform } from "../platform/index.js";
import { sealer } from "../platform/sealer.js";
import { signStandardWebhook } from "../platform/standard-webhooks.js";
import { orderEventId, polarWebhookUrl, type RevenueKit, syncTeachable } from "../revenue/index.js";
import { PolarRefused } from "../revenue/polar.js";
import { TeachableRefused } from "../revenue/teachable.js";
import { revenueConnections, sites } from "../schema/index.js";
import { Seed, siteHandle, writeFxRates } from "../test/analytics-seed.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { createRoleUser, roleCredentials, testClickHouse } from "../test/clickhouse.js";
import { writeEnvelopes } from "../workers/pipeline/consumer.js";
import { clearSiteConfigMemo, collect, type CollectEnv } from "../workers/collect/collect.js";

/**
 * Polar and Teachable orders end to end against fake platforms: an admin connects with a token, a
 * signed Polar webhook (or a Teachable read) reaches the app, and the order goes through the real
 * collector, under the site's derived revenue key, as a `purchase` with revenue in the visit the
 * checkout link carried.
 */
const SECRET = "test-app-secret";
const POLAR_TOKEN = "polar_oat_valid_token_123";
const WEBHOOK_SECRET = `whsec_${btoa("w".repeat(32))}`;
const ANON = "0190f1c2-aaaa-7000-8000-000000000001";
const SESSION = "0190f1c2-bbbb-7000-8000-000000000002";

let app: TestApp;
let orgId: string;
let siteId: string;
let now = new Date();
let collectorDown = false;
const envelopes: IngestEnvelope[] = [];

const polarCalls = { webhooks: [] as { url: string; environment: string }[], deleted: [] as string[] };
const fakePolar: RevenueKit["polar"] = {
  organization: async (token) => {
    if (token === "polar_oat_scopeless_token") throw new PolarRefused(403, "insufficient_scope");
    if (token !== POLAR_TOKEN) throw new PolarRefused(401, "invalid_token");
    return { id: "org-polar-1", name: "Senshop Digital", environment: "sandbox" };
  },
  createWebhook: async (_token, environment, url) => {
    polarCalls.webhooks.push({ url, environment });
    return { id: `endpoint-${polarCalls.webhooks.length}`, secret: WEBHOOK_SECRET };
  },
  deleteWebhook: async (_token, _environment, id) => void polarCalls.deleted.push(id),
};

const teachable = {
  transactions: [] as { id: number; user_id: number; created_at: string; purchased_at: string; final_price: number; currency: string; status: string | null }[],
  reads: [] as string[],
  refused: false,
};
const fakeTeachable: RevenueKit["teachable"] = {
  check: async (apiKey) => {
    if (apiKey !== "teachable-key-123") throw new TeachableRefused(401, "unauthorized");
  },
  transactions: async (_key, after) => {
    if (teachable.refused) throw new TeachableRefused(401, "revoked");
    teachable.reads.push(after.toISOString());
    return teachable.transactions.filter((transaction) => new Date(transaction.created_at) > after);
  },
  userEmail: async (_key, userId) => `student${userId}@school.test`,
};

/** The collect Worker itself, reading the site configs the app published to its KV. */
const collectorEnv: CollectEnv = {
  EDGE_CONFIG: { get: async (key: string) => (app.kv.has(key) ? JSON.parse(app.kv.get(key)!) : null) } as unknown as CollectEnv["EDGE_CONFIG"],
  EVENTS: { send: async (body) => void envelopes.push(body) },
};
const collectorFetch: typeof fetch = async (input, init) => {
  if (collectorDown) return new Response(null, { status: 503 });
  const waits: Promise<unknown>[] = [];
  const response = await collect.fetch(new Request(input, init), collectorEnv, { waitUntil: (work) => void waits.push(work), passThroughOnException: () => {} } as ExecutionContext);
  await Promise.all(waits);
  return response;
};

const kit: RevenueKit = {
  appSecret: SECRET,
  sealer: sealer(SECRET, "tallyo/revenue/credential"),
  polar: fakePolar,
  teachable: fakeTeachable,
  origin: "http://app.test",
  collectOrigin: "https://t.test",
  fetch: collectorFetch,
};

async function polarWebhook(connectionId: string, data: unknown, options: { type?: string; secret?: string } = {}): Promise<Response> {
  const body = JSON.stringify({ type: options.type ?? "order.paid", timestamp: now.toISOString(), data });
  const timestamp = Math.floor(now.getTime() / 1000);
  const id = `msg_${Math.random().toString(36).slice(2)}`;
  return app.fetch(
    new Request(polarWebhookUrl("http://app.test", connectionId), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": id,
        "webhook-timestamp": String(timestamp),
        "webhook-signature": await signStandardWebhook(options.secret ?? WEBHOOK_SECRET, id, timestamp, body),
      },
      body,
    }),
  );
}

const polarOrder = (overrides: Record<string, unknown> = {}) => ({
  id: "ord_polar_1",
  status: "paid",
  net_amount: 4900,
  currency: "usd",
  billing_reason: "purchase",
  created_at: now.toISOString(),
  modified_at: now.toISOString(),
  metadata: { reference_id: `${ANON}_${SESSION}` },
  customer: { id: "cus_1", email: "Buyer@Example.com", external_id: null },
  product: { id: "prod_1", name: "Pro license" },
  ...overrides,
});

async function polarConnectionId(): Promise<string> {
  const [row] = await app.db.select({ id: revenueConnections.id }).from(revenueConnections).where(eq(revenueConnections.provider, "polar"));
  return row!.id;
}

beforeAll(async () => {
  app = await startApp({ revenue: kit, now: () => now });
  await addUsers(app.db, { id: "owner", email: "owner@senshop.tw" }, { id: "viewer", email: "viewer@senshop.tw" });
  orgId = (await app.as("owner").call("createOrg", { name: "Senshop" })).id;
  siteId = (await app.as("owner", orgId).call("createSite", { name: "Senshop", domain: "www.senshop.tw" })).id;
  await app.as("owner", orgId).call("inviteMember", { email: "viewer@senshop.tw", role: "viewer" });
  await app.as("viewer").call("acceptInvitation", { token: /\/invite\/(\w+)/.exec(app.mail.at(-1)!.text)![1]! });
});

afterAll(() => app.close());

beforeEach(() => {
  envelopes.length = 0;
  collectorDown = false;
  clearSiteConfigMemo();
});

describe("Polar", () => {
  test("a token Polar refuses, or one without the scopes, says so and links nothing", async () => {
    await expect(app.as("owner", orgId).call("connectPolar", { siteId, token: "polar_oat_wrong_token" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(app.as("owner", orgId).call("connectPolar", { siteId, token: "polar_oat_scopeless_token" })).rejects.toMatchObject({ code: "invalid_input" });
    expect((await app.as("owner", orgId).call("getRevenueConnections", { siteId })).polar).toBeNull();
  });

  test("connecting creates the order webhook on the token's organization and opens the site's revenue key", async () => {
    const state = await app.as("owner", orgId).call("connectPolar", { siteId, token: POLAR_TOKEN });
    expect(state).toMatchObject({ status: "connected", organization: "Senshop Digital", environment: "sandbox", lastOrderAt: null });
    const id = await polarConnectionId();
    expect(polarCalls.webhooks.at(-1)).toEqual({ url: `http://app.test/webhooks/revenue/polar?connection=${id}`, environment: "sandbox" });
    const [site] = await app.db.select({ hash: sites.revenueIngestHash }).from(sites).where(eq(sites.id, siteId));
    expect(site!.hash).toMatch(/^[0-9a-f]{64}$/);
    const [stored] = await app.db.select().from(revenueConnections).where(eq(revenueConnections.id, id));
    expect(stored!.credential).not.toContain(POLAR_TOKEN);
    await publishChanged(app.db, platform());
  });

  test("a paid order from a checkout link becomes revenue in the visit that clicked it, the email hashed", async () => {
    const response = await polarWebhook(await polarConnectionId(), polarOrder());
    expect(response.status).toBe(202);
    expect(envelopes).toHaveLength(1);
    const [event] = envelopes[0]!.events;
    expect(event).toMatchObject({
      kind: "track",
      name: "purchase",
      distinctId: ANON,
      session: { inherit: true, sessionId: SESSION },
      eventId: await orderEventId("polar", "ord_polar_1"),
      revenue: { orderId: "polar_ord_polar_1", amount: 49, currency: "USD" },
      properties: { source_platform: "polar", product: "Pro license", billing_reason: "purchase" },
    });
    expect(JSON.stringify(envelopes[0])).not.toMatch(/buyer@example\.com/i);
    expect(event).toHaveProperty("emailKey", expect.stringMatching(/^em_[0-9a-f]{64}$/));
    expect((await app.as("owner", orgId).call("getRevenueConnections", { siteId })).polar?.lastOrderAt).toBe(now.toISOString());
  });

  test("a renewal, which never passes a checkout, is sent as the visitor its customer first bought as", async () => {
    await polarWebhook(await polarConnectionId(), polarOrder({ id: "ord_renewal_1", billing_reason: "subscription_cycle", metadata: {} }));
    expect(envelopes[0]!.events[0]).toMatchObject({ distinctId: ANON, session: { inherit: true }, properties: { billing_reason: "subscription_cycle" } });
    expect((envelopes[0]!.events[0] as { session: unknown }).session).toEqual({ inherit: true });
  });

  test("an order with no checkout link joins the buyer by the site's user id, else by Polar's customer", async () => {
    await polarWebhook(await polarConnectionId(), polarOrder({ id: "ord_2", metadata: {}, customer: { id: "cus_2", email: "b@example.com", external_id: "user_42" } }));
    await polarWebhook(await polarConnectionId(), polarOrder({ id: "ord_3", metadata: {}, customer: { id: "cus_3", email: null, external_id: null } }));
    expect(envelopes.map((envelope) => envelope.events.at(-1)!).map((event) => (event.kind === "track" ? event.distinctId : event.kind))).toEqual(["user_42", "polar:cus_3"]);
  });

  test("a bad signature answers 401, other events 202, and an order the collector did not take 503 so Polar retries", async () => {
    const id = await polarConnectionId();
    expect((await polarWebhook(id, polarOrder(), { secret: `whsec_${btoa("x".repeat(32))}` })).status).toBe(401);
    expect((await polarWebhook(id, {}, { type: "checkout.created" })).status).toBe(202);
    collectorDown = true;
    expect((await polarWebhook(id, polarOrder({ id: "ord_4" }))).status).toBe(503);
    expect((await polarWebhook("rev_unknown123456", polarOrder())).status).toBe(404);
    expect(envelopes).toEqual([]);
  });

  test("only admins see or change the links", async () => {
    await expect(app.as("viewer", orgId).call("getRevenueConnections", { siteId })).rejects.toBeDefined();
  });
});

describe("a subscription's renewals", () => {
  test("add to the person who subscribed, signed in or not, who stays credited to the source that brought them", async () => {
    const ch = await testClickHouse();
    const pipeline = await createRoleUser(ch, "tallyo_pipeline");
    await createRoleUser(ch, "tallyo_analytics");
    await writeFxRates(ch.owner, [
      { day: "2026-01-01", currency: "USD", perUsd: 1 },
      { day: "2026-01-01", currency: "TWD", perUsd: 32 },
    ]);
    const [site] = await app.db.select({ chId: sites.chId, currency: sites.currency }).from(sites).where(eq(sites.id, siteId));
    const real = Date.now();
    const ago = (minutes: number) => new Date(real - minutes * 60_000).toISOString();
    const subscriber = "0193a6f2-7c1e-7b40-9f00-00000000d001";
    const guest = "0193a6f2-7c1e-7b40-9f00-00000000d002";
    const seed = new Seed(site!.chId, site!.currency);
    const subscribed = seed.visit({ who: subscriber, at: ago(6 * 1440), channel: "Paid Search", referrer: "google.com", landing: "/pricing", events: [{ path: "/pricing" }, { path: "/sign-up", after: 2 }] });
    seed.identify(subscriber, "u_sub", ago(6 * 1440 - 3));
    seed.visit({ who: "u_sub", anon: subscriber, session: subscribed, at: ago(6 * 1440 - 4), events: [{ path: "/billing" }] });
    const bought = seed.visit({ who: guest, at: ago(5 * 1440), channel: "Organic Social", referrer: "instagram.com", landing: "/lp", events: [{ path: "/lp" }] });
    await seed.write(pipeline);

    const signedIn = { id: "cus_sub", email: "sub@senshop.tw", external_id: "org_sub00001" };
    const anonymous = { id: "cus_guest", email: "guest@senshop.tw", external_id: null };
    const order = (id: string, at: string, customer: object, reference?: string) =>
      polarOrder({ id, net_amount: 89000, currency: site!.currency.toLowerCase(), created_at: at, modified_at: at, customer, metadata: reference ? { reference_id: reference } : {} });
    for (const data of [
      order("ord_sub_1", ago(6 * 1440 - 10), signedIn, `${subscriber}_${subscribed}`),
      order("ord_guest_1", ago(5 * 1440 - 5), anonymous, `${guest}_${bought}`),
      order("ord_sub_2", ago(2), { ...signedIn, email: "renamed@senshop.tw" }),
      order("ord_guest_2", ago(1), anonymous),
    ]) {
      envelopes.length = 0;
      expect((await polarWebhook(await polarConnectionId(), data)).status).toBe(202);
      await writeEnvelopes(pipeline, envelopes, { target: "events_v2", writer: "live" });
    }

    const deps = { clickhouse: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")), goals: async () => [], now: () => new Date(real) };
    const list = (kind: "users" | "anonymous") =>
      listVisitors(deps, siteHandle(site!.chId, "Asia/Taipei", site!.currency), { range: { from: ago(8 * 1440).slice(0, 10), to: ago(-1440).slice(0, 10) }, filters: [], kind, search: "", limit: 50, goals: [] });
    expect((await list("users")).visitors).toEqual([expect.objectContaining({ userId: "u_sub", firstSource: "google.com · Paid Search", visits: 1, revenue: 1780 })]);
    expect((await list("anonymous")).visitors).toEqual([expect.objectContaining({ anonymousId: guest, firstSource: "instagram.com · Organic Social", visits: 1, revenue: 1780 })]);
  }, 60_000);
});

describe("Teachable", () => {
  test("a key Teachable refuses says so", async () => {
    await expect(app.as("owner", orgId).call("connectTeachable", { siteId, apiKey: "wrong-key-0000" })).rejects.toMatchObject({ code: "invalid_input" });
  });

  test("each read sends the paid transactions since connecting as the student's orders, once", async () => {
    const start = now.getTime();
    await app.as("owner", orgId).call("connectTeachable", { siteId, apiKey: "teachable-key-123" });
    const state = await app.as("owner", orgId).call("getRevenueConnections", { siteId });
    expect(state.teachable).toMatchObject({ status: "connected", lastOrderAt: null });
    expect(state.teachableHeadCode).toContain('window.tallyo.identify("teachable:" + id)');
    expect(state.teachableHeadCode).toContain("{{ current_user.id }}");

    const at = (minutesAfterConnecting: number) => new Date(start + minutesAfterConnecting * 60_000).toISOString();
    teachable.transactions = [
      { id: 500, user_id: 6, created_at: at(-10), purchased_at: at(-10), final_price: 99000, currency: "TWD", status: "paid" },
      { id: 501, user_id: 7, created_at: at(5), purchased_at: at(5), final_price: 199000, currency: "TWD", status: "paid" },
      { id: 502, user_id: 8, created_at: at(7), purchased_at: at(7), final_price: 5000, currency: "TWD", status: null },
    ];
    now = new Date(start + 10 * 60_000);
    await syncTeachable(app.db, kit, now);
    expect(envelopes.flatMap((envelope) => envelope.events)).toMatchObject([
      { kind: "track", name: "purchase", distinctId: "teachable:7", revenue: { orderId: "teachable_501", amount: 1990, currency: "TWD" } },
    ]);
    expect(envelopes[0]!.events[0]).toHaveProperty("emailKey", expect.stringMatching(/^em_/));

    envelopes.length = 0;
    await syncTeachable(app.db, kit, now);
    expect(envelopes).toEqual([]);

    now = new Date(now.getTime() + 6 * 60_000);
    await syncTeachable(app.db, kit, now);
    expect(envelopes.flatMap((envelope) => envelope.events.map((event) => (event.kind === "track" ? event.eventId : event.kind)))).toEqual([await orderEventId("teachable", "501")]);
    expect((await app.as("owner", orgId).call("getRevenueConnections", { siteId })).teachable?.lastOrderAt).toBe(at(5));
  });

  test("a key Teachable stops accepting marks the link to connect again", async () => {
    teachable.refused = true;
    now = new Date(now.getTime() + 6 * 60_000);
    await syncTeachable(app.db, kit, now);
    expect((await app.as("owner", orgId).call("getRevenueConnections", { siteId })).teachable?.status).toBe("revoked");
    teachable.refused = false;
  });
});

describe("disconnecting", () => {
  test("removes Polar's webhook, and the revenue key closes with the last link", async () => {
    await app.as("owner", orgId).call("disconnectRevenue", { siteId, provider: "polar" });
    expect(polarCalls.deleted).toEqual(["endpoint-1"]);
    let [site] = await app.db.select({ hash: sites.revenueIngestHash }).from(sites).where(eq(sites.id, siteId));
    expect(site!.hash).not.toBeNull();
    await app.as("owner", orgId).call("disconnectRevenue", { siteId, provider: "teachable" });
    [site] = await app.db.select({ hash: sites.revenueIngestHash }).from(sites).where(eq(sites.id, siteId));
    expect(site!.hash).toBeNull();
    expect(await app.as("owner", orgId).call("getRevenueConnections", { siteId })).toMatchObject({ polar: null, teachable: null });
  });
});
