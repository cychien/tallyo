import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { browserPayloadSchema } from "../ingest/wire.js";
import { install } from "./src/tallyo.js";
import { createStore } from "./src/state.js";

class MemoryStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

let sent: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[];
let status: number;

function page(href: string, referrer = "", cookie = "") {
  const url = new URL(href);
  vi.stubGlobal("location", url);
  vi.stubGlobal("document", { referrer, cookie, currentScript: null });
}

beforeEach(() => {
  sent = [];
  status = 204;
  vi.stubGlobal("localStorage", new MemoryStorage());
  vi.stubGlobal("history", { pushState: () => {}, replaceState: () => {} });
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => callback());
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return new Response(null, { status });
  });
  page("https://shop.example.com/pricing?utm_source=newsletter&utm_medium=email");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function script(data: Record<string, string>, src = "https://t.tallyo.app/t.js"): HTMLScriptElement {
  return { dataset: data, src } as unknown as HTMLScriptElement;
}

const flush = () => new Promise((done) => setTimeout(done, 0));

describe("A4 the anonymous id never expires from inactivity", () => {
  test("the same browser returning after 90 days is the same visitor, in a new session", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-08-01T02:00:00Z"));
    install(script({ site: "pk_abcdef", auto: "false" }))!.pageview();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    vi.setSystemTime(new Date("2026-10-30T02:00:00Z"));
    install(script({ site: "pk_abcdef", auto: "false" }))!.pageview();
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    const [first, second] = sent.map((s) => (s.body.events as Record<string, unknown>[])[0]!);
    expect(second!.distinct_id).toBe(first!.distinct_id);
    expect(second!.session_id).not.toBe(first!.session_id);
    expect(second!.session_entry).toBe(true);
  });

  test("D43 a visitor whose storage Safari cleared adopts the proxy's tly_id cookie", () => {
    page("https://shop.example.com/", "", "other=1; tly_id=0190f1c2-aaaa-7000-8000-000000000001");
    expect(createStore("pk_abcdef", false).read().anonId).toBe("0190f1c2-aaaa-7000-8000-000000000001");
  });
});

describe("events on the wire", () => {
  test("every payload passes the collector's schema, carries the session entry and time, and no raw email", async () => {
    page("https://shop.example.com/pricing?utm_source=newsletter&utm_medium=email", "https://mail.google.com/");
    const tallyo = install(script({ site: "pk_abcdef" }))!;
    tallyo.track("begin_checkout", { email: " Buyer@Example.com ", plan: "pro" });
    tallyo.revenue({ orderId: "A-1001", amount: 1990, currency: "twd" });
    await vi.waitFor(() => expect(sent).toHaveLength(3));
    for (const { url, body } of sent) {
      expect(url).toBe("https://t.tallyo.app/e");
      expect(browserPayloadSchema.safeParse(body).success).toBe(true);
    }
    const [pageview, checkout, purchase] = sent.map((s) => (s.body.events as Record<string, unknown>[])[0]!);
    expect(pageview).toMatchObject({ name: "$pageview", session_entry: true, entry: { referrer: "https://mail.google.com/", landing: "/pricing?utm_source=newsletter&utm_medium=email" } });
    expect(checkout).toMatchObject({
      name: "begin_checkout",
      session_entry: false,
      session_id: pageview!.session_id,
      properties: { plan: "pro" },
      email_hash: "6a6c26195c3682faa816966af789717c3bfa834eee6c599d667d2b3429c27cfd",
      anon_id: pageview!.distinct_id,
    });
    expect(JSON.stringify(sent).toLowerCase()).not.toContain("buyer@example.com");
    expect(purchase).toMatchObject({ name: "purchase", revenue: { order_id: "A-1001", amount: 1990, currency: "TWD" } });
  });

  test("events go to the collector that served t.js, whatever its domain, unless data-api names another", async () => {
    install(script({ site: "pk_abcdef", auto: "false" }, "https://t.gettallyo.com/t.js"))!.pageview();
    install(script({ site: "pk_abcdef", auto: "false", api: "https://collect.example.net" }, "https://t.gettallyo.com/t.js"))!.pageview();
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent.map((s) => s.url)).toEqual(["https://t.gettallyo.com/e", "https://collect.example.net/e"]);
  });

  test("identify sends $identify with the anonymous id, then events carry the user id; reset starts a new visitor", async () => {
    const tallyo = install(script({ site: "pk_abcdef", auto: "false" }))!;
    const anon = tallyo.getDistinctId();
    tallyo.identify("user_42");
    tallyo.track("signup");
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    const [identify, signup] = sent.map((s) => (s.body.events as Record<string, unknown>[])[0]!);
    expect(identify).toMatchObject({ name: "$identify", distinct_id: "user_42", anon_id: anon });
    expect(signup).toMatchObject({ name: "signup", distinct_id: "user_42" });
    tallyo.reset();
    expect(tallyo.getDistinctId()).not.toBe(anon);
    expect(tallyo.getDistinctId()).not.toBe("user_42");
  });

  test("D24 with consent required nothing is stored until consent(true), and the ids stay the same", async () => {
    const tallyo = install(script({ site: "pk_abcdef", consent: "required", auto: "false" }))!;
    const id = tallyo.getDistinctId();
    expect(localStorage.getItem("tallyo:pk_abcdef")).toBeNull();
    tallyo.consent(true);
    expect(JSON.parse(localStorage.getItem("tallyo:pk_abcdef")!).anonId).toBe(id);
  });

  test("a 503 parks the payload and the next page load resends the same event id once", async () => {
    status = 503;
    install(script({ site: "pk_abcdef" }));
    await vi.waitFor(() => expect(localStorage.getItem("tallyo:pk_abcdef:parked")).not.toBeNull());
    const eventId = (sent[0]!.body.events as Record<string, unknown>[])[0]!.id;
    status = 204;
    install(script({ site: "pk_abcdef", auto: "false" }));
    await flush();
    expect(sent).toHaveLength(2);
    expect((sent[1]!.body.events as Record<string, unknown>[])[0]!.id).toBe(eventId);
    expect(localStorage.getItem("tallyo:pk_abcdef:parked")).toBeNull();
  });

  test("D43 a same-origin proxy with the cookie opted in gets the anonymous id header; the default collector never does", async () => {
    const proxied = install(script({ site: "pk_abcdef", api: "/tallyo", cookie: "true", auto: "false" }))!;
    proxied.pageview();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.url).toBe("https://shop.example.com/tallyo/e");
    expect(sent[0]!.headers["x-tallyo-cookie"]).toBe(proxied.getDistinctId());
    install(script({ site: "pk_abcdef", cookie: "true", auto: "false" }))!.pageview();
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]!.headers["x-tallyo-cookie"]).toBeUndefined();
  });
});
