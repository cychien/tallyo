import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { registry } from "../actions/index.js";
import { browserPayloadSchema } from "../ingest/index.js";
import { platform } from "../platform/index.js";
import { edgePublications } from "../schema/index.js";
import { startApp, type TestApp } from "../test/app.js";
import { DEMO_ACTIONS, DEMO_HISTORY_DAYS, DEMO_TOKEN_PREFIX, DEMOS, demoTokenFor } from "./identity.js";
import { ensureDemo } from "./setup.js";
import { DEMO_STORES, demoRequests, MAX_VISIT_MS } from "./traffic.js";

const TOKEN = `${DEMO_TOKEN_PREFIX}spec`;
const { orgId: DEMO_ORG_ID, siteId: DEMO_SITE_ID } = DEMOS["zh-TW"];
const TW = DEMO_STORES["zh-TW"];

describe("the demo's traffic", () => {
  const demoRequestsOf = (from: Date, to: Date) => demoRequests(TW, from, to);
  const to = new Date("2026-11-09T12:00:00Z");
  const from = new Date(to.getTime() - 86_400_000);
  const ids = (requests: ReturnType<typeof demoRequests>) => requests.flatMap((request) => request.payload.events.map((event) => event.id));

  test("is the same every time it is generated", () => {
    expect(demoRequestsOf(from, to)).toEqual(demoRequestsOf(from, to));
  });

  test("splits into windows without losing or repeating an event", () => {
    const middle = new Date(from.getTime() + 7 * 3_600_000 + 12_345);
    const whole = ids(demoRequestsOf(from, to)).sort();
    const halves = [...ids(demoRequestsOf(from, middle)), ...ids(demoRequestsOf(middle, to))].sort();
    expect(halves).toEqual(whole);
  });

  test("is what the browser script sends, and only inside the window", () => {
    const requests = demoRequestsOf(from, to);
    expect(requests.length).toBeGreaterThan(1_000);
    for (const request of requests) {
      expect(browserPayloadSchema.safeParse(request.payload).success).toBe(true);
      for (const event of request.payload.events) {
        expect(event.ts).toBeGreaterThan(from.getTime());
        expect(event.ts).toBeLessThanOrEqual(to.getTime());
        expect(event.ts).toBeLessThanOrEqual(request.receivedAt.getTime());
      }
    }
  });

  test("each language's store draws its own visitors, in its own currency and places", () => {
    const stores = Object.values(DEMO_STORES);
    const idSets = stores.map((store) => new Set(demoRequests(store, from, to).flatMap((request) => request.payload.events.map((event) => event.id))));
    for (const [index, ids] of idSets.entries()) for (const other of idSets.slice(index + 1)) expect([...ids].some((id) => other.has(id))).toBe(false);
    for (const store of stores) {
      const requests = demoRequests(store, from, to);
      expect(requests.length).toBeGreaterThan(1_000);
      expect(new Set(requests.flatMap((request) => request.payload.events.flatMap((event) => (event.revenue ? [event.revenue.currency] : []))))).toEqual(new Set([store.currency]));
      expect(new Set(requests.map((request) => request.geo.country)).has(store.places[0]![0].country)).toBe(true);
      expect(requests.every((request) => request.payload.site === store.publicKey)).toBe(true);
    }
  });

  test("keeps every visit shorter than the overlap a window reads back", () => {
    const sessions = new Map<string, { first: number; last: number }>();
    for (const request of demoRequestsOf(from, to)) {
      for (const event of request.payload.events) {
        const span = sessions.get(event.session_id) ?? { first: event.ts, last: event.ts };
        sessions.set(event.session_id, { first: Math.min(span.first, event.ts), last: Math.max(span.last, event.ts) });
      }
    }
    for (const span of sessions.values()) expect(span.last - span.first).toBeLessThan(MAX_VISIT_MS);
  });
});

describe("the demo through the app", () => {
  let app: TestApp;
  const previous = process.env.DEMO_TOKEN;

  beforeAll(async () => {
    process.env.DEMO_TOKEN = TOKEN;
    app = await startApp();
    expect(await ensureDemo(app.db, platform())).toBe(true);
    await app.settled();
  });

  afterAll(async () => {
    process.env.DEMO_TOKEN = previous;
    await app.close();
  });

  test("is set up once", async () => {
    expect(await ensureDemo(app.db, platform())).toBe(false);
  });

  test("reads each language's demo org with that store's token, and only it", async () => {
    for (const store of Object.values(DEMO_STORES)) {
      const demo = app.withKey(demoTokenFor(TOKEN, store.locale));
      expect(await demo.call("listMyOrgs", {})).toEqual([expect.objectContaining({ id: store.orgId, name: store.orgName, role: "viewer" })]);
      expect((await demo.call("listSites", {})).map((site) => site.id)).toEqual([store.siteId]);
      expect((await demo.call("listGoals", { siteId: store.siteId as never })).map((goal) => goal.name).sort()).toEqual(store.goals.map((goal) => goal.name).sort());
    }
    expect(DEMO_ORG_ID).toBe("org_tallyodemo");
  });

  test("calls nothing outside its read-only list", async () => {
    const demo = app.withKey(TOKEN);
    await expect(demo.call("getProfile", {})).rejects.toMatchObject({ code: "not_found" });
    await expect(demo.call("createSite", { name: "x", domain: "x.com" } as never)).rejects.toMatchObject({ code: "not_found" });
    await expect(demo.call("pinGoals", { siteId: DEMO_SITE_ID as never, goalIds: [] })).rejects.toMatchObject({ code: "not_found" });
  });

  test("lists only actions that read", () => {
    for (const name of DEMO_ACTIONS) {
      const action = registry.get(name);
      expect(action, name).toBeDefined();
      expect(action!.writes ?? [], name).toEqual([]);
    }
  });

  test("refuses a token that is not the configured one", async () => {
    await expect(app.withKey(`${DEMO_TOKEN_PREFIX}other`).call("listSites", {})).rejects.toBeDefined();
  });

  test("keeps each store's history short, by retention", async () => {
    const rows = await app.db.select({ siteId: edgePublications.siteId, retentionDays: edgePublications.retentionDays }).from(edgePublications).where(inArray(edgePublications.siteId, Object.values(DEMOS).map((demo) => demo.siteId)));
    expect(rows.map((row) => row.retentionDays)).toEqual(Object.values(DEMOS).map(() => DEMO_HISTORY_DAYS));
  });

  test("never collects from the edge", () => {
    const configs = [...app.kv.values()].map((value) => JSON.parse(value) as { chId: number; collecting: boolean });
    for (const store of Object.values(DEMO_STORES)) expect(configs.find((entry) => entry.chId === store.chId)?.collecting).toBe(false);
  });
});
