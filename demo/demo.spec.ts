import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { registry } from "../actions/index.js";
import { browserPayloadSchema } from "../ingest/index.js";
import { platform } from "../platform/index.js";
import { startApp, type TestApp } from "../test/app.js";
import { DEMO_ACTIONS, DEMO_CH_ID, DEMO_ORG_ID, DEMO_SITE_ID, DEMO_TOKEN_PREFIX } from "./identity.js";
import { ensureDemo } from "./setup.js";
import { demoRequests, MAX_VISIT_MS } from "./traffic.js";

const TOKEN = `${DEMO_TOKEN_PREFIX}spec`;

describe("the demo's traffic", () => {
  const to = new Date("2026-11-09T12:00:00Z");
  const from = new Date(to.getTime() - 86_400_000);
  const ids = (requests: ReturnType<typeof demoRequests>) => requests.flatMap((request) => request.payload.events.map((event) => event.id));

  test("is the same every time it is generated", () => {
    expect(demoRequests(from, to)).toEqual(demoRequests(from, to));
  });

  test("splits into windows without losing or repeating an event", () => {
    const middle = new Date(from.getTime() + 7 * 3_600_000 + 12_345);
    const whole = ids(demoRequests(from, to)).sort();
    const halves = [...ids(demoRequests(from, middle)), ...ids(demoRequests(middle, to))].sort();
    expect(halves).toEqual(whole);
  });

  test("is what the browser script sends, and only inside the window", () => {
    const requests = demoRequests(from, to);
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

  test("keeps every visit shorter than the overlap a window reads back", () => {
    const sessions = new Map<string, { first: number; last: number }>();
    for (const request of demoRequests(from, to)) {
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

  test("reads the demo org with the token", async () => {
    const demo = app.withKey(TOKEN);
    expect(await demo.call("listMyOrgs", {})).toEqual([expect.objectContaining({ id: DEMO_ORG_ID, role: "viewer" })]);
    expect((await demo.call("listSites", {})).map((site) => site.id)).toEqual([DEMO_SITE_ID]);
    expect((await demo.call("listGoals", { siteId: DEMO_SITE_ID as never })).length).toBeGreaterThan(0);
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

  test("never collects from the edge", () => {
    const config = [...app.kv.values()].map((value) => JSON.parse(value) as { chId: number; collecting: boolean }).find((entry) => entry.chId === DEMO_CH_ID);
    expect(config?.collecting).toBe(false);
  });
});
