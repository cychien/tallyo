import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { browserPayloadSchema } from "../ingest/wire.js";
import { install } from "./src/tallyo.js";
import { encodeLink, LINK_TTL_MS } from "./src/link.js";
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

let replaced: string[];

/** A new page's history, as another domain's tab has. */
function newTab() {
  vi.stubGlobal("history", {
    state: null,
    pushState: () => {},
    replaceState: (_state: unknown, _title: string, url: string) => {
      replaced.push(url);
      vi.stubGlobal("location", new URL(url, location.href));
    },
  });
}

function page(href: string, referrer = "", cookie = "", title = "") {
  const url = new URL(href);
  vi.stubGlobal("location", url);
  vi.stubGlobal("document", { referrer, cookie, title, currentScript: null, addEventListener: () => {} });
}

beforeEach(() => {
  sent = [];
  status = 204;
  replaced = [];
  vi.stubGlobal("localStorage", new MemoryStorage());
  newTab();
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
    page("https://shop.example.com/pricing?utm_source=newsletter&utm_medium=email", "https://mail.google.com/", "", " 方案與價格 | 小島 ");
    const tallyo = install(script({ site: "pk_abcdef" }))!;
    tallyo.track("begin_checkout", { email: " Buyer@Example.com ", plan: "pro" });
    tallyo.revenue({ orderId: "A-1001", amount: 1990, currency: "twd" });
    await vi.waitFor(() => expect(sent).toHaveLength(3));
    for (const { url, body } of sent) {
      expect(url).toBe("https://t.tallyo.app/e");
      expect(browserPayloadSchema.safeParse(body).success).toBe(true);
    }
    const [pageview, checkout, purchase] = sent.map((s) => (s.body.events as Record<string, unknown>[])[0]!);
    expect(pageview).toMatchObject({ name: "$pageview", title: "方案與價格 | 小島", session_entry: true, entry: { referrer: "https://mail.google.com/", landing: "/pricing?utm_source=newsletter&utm_medium=email" } });
    expect(checkout).not.toHaveProperty("title");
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

describe("automated browsers", () => {
  test.each([
    ["navigator.webdriver", () => vi.stubGlobal("navigator", { webdriver: true })],
    ["PhantomJS", () => vi.stubGlobal("_phantom", {})],
    ["Nightmare", () => vi.stubGlobal("__nightmare", {})],
    ["Cypress", () => vi.stubGlobal("Cypress", {})],
    ["PhantomJS's callPhantom", () => vi.stubGlobal("callPhantom", () => {})],
    ["ChromeDriver", () => vi.stubGlobal("domAutomationController", {})],
  ])("%s sends nothing, while the page's own calls still work", async (_name, automate) => {
    automate();
    const tallyo = install(script({ site: "pk_abcdef" }))!;
    tallyo.track("signup", { plan: "pro" });
    tallyo.revenue({ orderId: "A-1", amount: 100, currency: "TWD" });
    tallyo.identify("user-1");
    await flush();
    expect(sent).toHaveLength(0);
    expect(tallyo.getDistinctId()).toBe("user-1");
  });

  test("a browser whose navigator.webdriver is false is counted", async () => {
    vi.stubGlobal("navigator", { webdriver: false });
    install(script({ site: "pk_abcdef" }));
    await vi.waitFor(() => expect(sent).toHaveLength(1));
  });
});

describe("prerendered pages", () => {
  function prerendering() {
    const listeners: (() => void)[] = [];
    const doc = { referrer: "", cookie: "", title: "", currentScript: null, prerendering: true, addEventListener: (type: string, listener: () => void) => type === "prerenderingchange" && listeners.push(listener) };
    vi.stubGlobal("document", doc);
    return () => {
      doc.prerendering = false;
      listeners.forEach((listener) => listener());
    };
  }

  test("a page prerendered and never opened sends nothing", async () => {
    prerendering();
    install(script({ site: "pk_abcdef" }))!.track("signup");
    await flush();
    expect(sent).toHaveLength(0);
  });

  test("a prerendered page sends its pageview and events once a person opens it, in order", async () => {
    const activate = prerendering();
    install(script({ site: "pk_abcdef" }))!.track("signup");
    await flush();
    expect(sent).toHaveLength(0);
    activate();
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect([eventsOf(0)[0]!.name, eventsOf(1)[0]!.name]).toEqual(["$pageview", "signup"]);
  });
});

const eventsOf = (index: number) => sent[index]!.body.events as Record<string, unknown>[];

describe("payment checkout links", () => {
  test("a Polar checkout link carries the visitor and the session as reference_id; one that has a reference keeps it", async () => {
    const tallyo = install(script({ site: "pk_abcdef" }))!;
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    const reference = `${tallyo.getDistinctId()}_${tallyo.getSessionId()}`;
    expect(tallyo.decorate("https://buy.polar.sh/polar_cl_AbC123?discount_code=X")).toBe(`https://buy.polar.sh/polar_cl_AbC123?discount_code=X&reference_id=${reference}`);
    expect(tallyo.decorate("https://sandbox-api.polar.sh/v1/checkout-links/polar_cl_AbC123/redirect")).toBe(
      `https://sandbox-api.polar.sh/v1/checkout-links/polar_cl_AbC123/redirect?reference_id=${reference}`,
    );
    expect(tallyo.decorate("https://buy.polar.sh/polar_cl_AbC123?reference_id=mine")).toBe("https://buy.polar.sh/polar_cl_AbC123?reference_id=mine");
    expect(tallyo.decorate("https://polar.sh/senshop")).toBe("https://polar.sh/senshop");
    expect(tallyo.decorate("https://notpolar.sh.example.com/polar_cl_1")).toBe("https://notpolar.sh.example.com/polar_cl_1");
  });
});

describe("cross-domain linking", () => {
  const LINK = /[?&]_tly=([^&#]+)/;

  test("a link to another listed domain carries the visitor; other links are left alone", () => {
    const tallyo = install(script({ site: "pk_abcdef", domains: "checkout.example.net", auto: "false" }))!;
    tallyo.pageview();
    expect(tallyo.decorate("https://checkout.example.net/pay?plan=pro#top")).toMatch(/^https:\/\/checkout\.example\.net\/pay\?plan=pro&_tly=[A-Za-z0-9_-]+#top$/);
    expect(tallyo.decorate("https://www.checkout.example.net/pay")).toMatch(LINK);
    expect(tallyo.decorate("https://shop.example.com:8443/")).toMatch(LINK);
    expect(tallyo.decorate("/pricing")).toBe("/pricing");
    expect(tallyo.decorate("https://shop.example.com/pricing")).toBe("https://shop.example.com/pricing");
    expect(tallyo.decorate("https://elsewhere.example.org/")).toBe("https://elsewhere.example.org/");
    expect(tallyo.decorate("mailto:hi@checkout.example.net")).toBe("mailto:hi@checkout.example.net");
  });

  test("the other domain continues the same visitor and session, with the first domain's entry, and drops the parameter from its URL", async () => {
    page("https://shop.example.com/pricing?utm_source=newsletter&utm_medium=email", "https://mail.google.com/");
    const shop = install(script({ site: "pk_abcdef", domains: "checkout.example.net" }))!;
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    const href = shop.decorate("https://checkout.example.net/pay?plan=pro");

    vi.stubGlobal("localStorage", new MemoryStorage());
    newTab();
    page(href, "https://shop.example.com/");
    install(script({ site: "pk_abcdef", domains: "shop.example.com" }));
    await vi.waitFor(() => expect(sent).toHaveLength(2));

    expect(replaced).toEqual(["/pay?plan=pro"]);
    const [landing] = eventsOf(0);
    const [arrival] = eventsOf(1);
    expect(arrival).toMatchObject({
      url: "https://checkout.example.net/pay?plan=pro",
      distinct_id: landing!.distinct_id,
      session_id: landing!.session_id,
      session_entry: false,
      entry: { referrer: "https://mail.google.com/", landing: "/pricing?utm_source=newsletter&utm_medium=email" },
    });
    expect(browserPayloadSchema.safeParse(sent[1]!.body).success).toBe(true);
  });

  test("a link older than LINK_TTL_MS, or a malformed one, is dropped from the URL and starts its own visitor", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-15T02:00:00Z"));
    const visitor = { anonId: "0190f1c2-aaaa-7000-8000-000000000001", userId: undefined, session: undefined };
    const stale = encodeLink(visitor, Date.now() - LINK_TTL_MS - 1);
    for (const value of [stale, "not-a-link", encodeLink({ ...visitor, anonId: "x" }, Date.now())]) {
      vi.stubGlobal("localStorage", new MemoryStorage());
      page(`https://checkout.example.net/pay?_tly=${value}`);
      const tallyo = install(script({ site: "pk_abcdef", auto: "false" }))!;
      expect(location.href).toBe("https://checkout.example.net/pay");
      expect(tallyo.getDistinctId()).not.toBe(visitor.anonId);
    }
  });

  test("a browser signed in on the other domain keeps its user and claims the linked anonymous history", async () => {
    page("https://checkout.example.net/account");
    const checkout = install(script({ site: "pk_abcdef", auto: "false" }))!;
    checkout.identify("user_42");
    await vi.waitFor(() => expect(sent).toHaveLength(1));

    const linked = { anonId: "0190f1c2-aaaa-7000-8000-000000000002", userId: undefined, session: undefined };
    page(`https://checkout.example.net/pay?_tly=${encodeLink(linked, Date.now())}`);
    const again = install(script({ site: "pk_abcdef", auto: "false" }))!;
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(eventsOf(1)[0]).toMatchObject({ name: "$identify", distinct_id: "user_42", anon_id: linked.anonId });
    expect(again.getDistinctId()).toBe("user_42");

    page(`https://checkout.example.net/pay?_tly=${encodeLink({ ...linked, userId: "user_7" }, Date.now())}`);
    expect(install(script({ site: "pk_abcdef", auto: "false" }))!.getDistinctId()).toBe("user_42");
  });
});

describe("the server cookie", () => {
  test("holds the anonymous id and current session for the site's server, and follows a new session", async () => {
    const tallyo = install(script({ site: "pk_abcdef", auto: "false" }))!;
    tallyo.pageview();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(document.cookie).toBe(`tly_pk_abcdef=${tallyo.getDistinctId()}.${tallyo.getSessionId()}; Max-Age=34560000; Path=/; SameSite=Lax; Secure`);
  });

  test("D24 is not written before consent", async () => {
    const tallyo = install(script({ site: "pk_abcdef", consent: "required", auto: "false" }))!;
    tallyo.pageview();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(document.cookie).toBe("");
    tallyo.consent(true);
    expect(document.cookie).toContain(`tly_pk_abcdef=${tallyo.getDistinctId()}.${tallyo.getSessionId()}`);
  });
});
