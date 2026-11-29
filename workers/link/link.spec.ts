import { beforeEach, describe, expect, test } from "vitest";

import { type LinkClickMessage, linkHostKey, linkNamespaceKey, type LinkRoute, linkRouteKey } from "../../ingest/index.js";
import { clearLinkMemo, link, type LinkEnv } from "./link.js";

const SITE = "site_abc123";
const ROUTE: LinkRoute = { v: 1, linkId: "lnk_mia00001", chId: 7, target: "https://senshop.tw/sale?utm_source=ig&_tl=lnk_mia00001", blocked: false };
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

function harness(entries: Readonly<Record<string, unknown>> = { [linkNamespaceKey("senshop")]: { v: 1, siteId: SITE }, [linkRouteKey(SITE, "mia")]: ROUTE }) {
  const sent: LinkClickMessage[] = [];
  const waits: Promise<unknown>[] = [];
  const reads: string[] = [];
  const env: LinkEnv = {
    EDGE_CONFIG: { get: async (key) => (reads.push(key), entries[key] ?? null) },
    CLICKS: { send: async (body) => void sent.push(body) },
  };
  const ctx = { waitUntil: (work: Promise<unknown>) => void waits.push(work), passThroughOnException: () => {} } as unknown as ExecutionContext;
  const get = async (path: string, headers: Record<string, string> = { "user-agent": SAFARI }, method = "GET", asn = 3462, host = "tallyo.link") => {
    const request = Object.assign(new Request(`https://${host}${path}`, { method, headers }), { cf: { asn } });
    const response = await link.fetch(request, env, ctx);
    await Promise.all(waits);
    return response;
  };
  return { get, sent, reads };
}

beforeEach(() => clearLinkMemo());

describe("link Worker", () => {
  test("a click redirects to the target with no caching and is counted once per browser per half hour", async () => {
    const { get, sent } = harness();
    const first = await get("/senshop/MIA");
    expect(first.status).toBe(302);
    expect(first.headers.get("location")).toBe(ROUTE.target);
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect(first.headers.get("set-cookie")).toBe("tl_lnk_mia00001=1; Max-Age=1800; Path=/senshop/mia; Secure; HttpOnly; SameSite=Lax");
    expect(sent).toEqual([{ kind: "link_click", v: 1, chId: 7, linkId: "lnk_mia00001", timestamp: expect.any(String) }]);

    const again = await get("/senshop/mia", { "user-agent": SAFARI, cookie: "other=1; tl_lnk_mia00001=1" });
    expect(again.status).toBe(302);
    expect(again.headers.get("set-cookie")).toBeNull();
    expect(sent).toHaveLength(1);
  });

  test("previews, crawlers, prefetches and HEAD requests redirect without counting", async () => {
    const { get, sent } = harness();
    for (const agent of ["facebookexternalhit/1.1;line-poker/1.0", "Twitterbot/1.0", "Mozilla/5.0 (compatible; Googlebot/2.1)", "Slackbot-LinkExpanding 1.0", "WhatsApp/2.23", ""]) {
      expect((await get("/senshop/mia", { "user-agent": agent })).status).toBe(302);
    }
    expect((await get("/senshop/mia", { "user-agent": SAFARI, "sec-purpose": "prefetch" })).status).toBe(302);
    expect((await get("/senshop/mia", { "user-agent": SAFARI }, "HEAD")).status).toBe(302);
    expect(sent).toEqual([]);
  });

  test("a browser-looking click from a hosting network (a mail link scanner on Azure) redirects without counting", async () => {
    const { get, sent } = harness();
    expect((await get("/senshop/mia", { "user-agent": SAFARI }, "GET", 8075)).status).toBe(302);
    expect(sent).toEqual([]);
  });

  test("a person in Pinterest's in-app browser is counted", async () => {
    const { get, sent } = harness();
    await get("/senshop/mia", { "user-agent": `${SAFARI} [Pinterest/iOS]` });
    expect(sent).toHaveLength(1);
  });

  test("lookups, unknown codes included, are held in isolate memory, so repeats read KV no more", async () => {
    const { get, reads } = harness();
    await get("/senshop/mia");
    await get("/senshop/mia");
    await get("/senshop/made-up");
    await get("/senshop/made-up");
    await get("/nobody/x");
    await get("/nobody/y");
    expect(reads).toEqual([linkNamespaceKey("senshop"), linkRouteKey(SITE, "mia"), linkRouteKey(SITE, "made-up"), linkNamespaceKey("nobody")]);
  });

  test("a blocked link warns instead of redirecting; unknown codes and sites answer 404", async () => {
    const blocked = harness({ [linkNamespaceKey("senshop")]: { v: 1, siteId: SITE }, [linkRouteKey(SITE, "mia")]: { ...ROUTE, blocked: true } });
    const warned = await blocked.get("/senshop/mia");
    expect(warned.status).toBe(451);
    expect(await warned.text()).toContain("這個連結已停用");
    expect(blocked.sent).toEqual([]);

    const { get } = harness();
    expect((await get("/senshop/nope")).status).toBe(404);
    expect((await get("/nobody/mia")).status).toBe(404);
    expect((await get("/senshop/mia/extra")).status).toBe(404);
    expect((await get("/")).status).toBe(302);
    expect((await get("/senshop/mia", {}, "POST")).status).toBe(405);
  });

  test("a site's own domain resolves /<code> to the same route, counts the click with a cookie on that path, and sends its root to the site", async () => {
    const { get, sent, reads } = harness({ [linkHostKey("go.senshop.tw")]: { v: 1, siteId: SITE, home: "https://www.senshop.tw" }, [linkRouteKey(SITE, "mia")]: ROUTE });
    const own = (path: string) => get(path, { "user-agent": SAFARI }, "GET", 3462, "go.senshop.tw");
    const click = await own("/MIA");
    expect(click.status).toBe(302);
    expect(click.headers.get("location")).toBe(ROUTE.target);
    expect(click.headers.get("set-cookie")).toBe("tl_lnk_mia00001=1; Max-Age=1800; Path=/mia; Secure; HttpOnly; SameSite=Lax");
    expect(sent).toEqual([{ kind: "link_click", v: 1, chId: 7, linkId: "lnk_mia00001", timestamp: expect.any(String) }]);

    const root = await own("/");
    expect(root.status).toBe(302);
    expect(root.headers.get("location")).toBe("https://www.senshop.tw/");
    expect((await own("/senshop/mia")).status).toBe(404);
    expect((await own("/nope")).status).toBe(404);
    expect(await (await own("/robots.txt")).text()).toBe("User-agent: *\nAllow: /\n");
    const icon = await own("/favicon.ico");
    expect(icon.status).toBe(302);
    expect(icon.headers.get("location")).toBe("https://www.senshop.tw/favicon.ico");
    expect(reads).toEqual([linkHostKey("go.senshop.tw"), linkRouteKey(SITE, "mia"), linkRouteKey(SITE, "nope")]);
  });

  test("tallyo.link and the local Worker serve tallyo.link's paths without a host entry; a hostname with none serves nothing", async () => {
    const { get, reads } = harness();
    expect((await get("/senshop/mia")).status).toBe(302);
    expect((await get("/senshop/mia", { "user-agent": SAFARI }, "GET", 3462, "localhost")).status).toBe(302);
    expect(reads).not.toContain(linkHostKey("tallyo.link"));
    expect(reads).not.toContain(linkHostKey("localhost"));
    expect(await (await get("/robots.txt")).text()).toBe("User-agent: *\nAllow: /\n");
    expect((await get("/favicon.ico")).headers.get("location")).toBe("https://gettallyo.com/favicon.ico");
    const unproven = (path: string) => get(path, { "user-agent": SAFARI }, "GET", 3462, "go.brand.com");
    expect((await unproven("/senshop/mia")).status).toBe(404);
    expect((await unproven("/mia")).status).toBe(404);
    expect((await unproven("/")).status).toBe(404);
    expect(reads).toContain(linkHostKey("go.brand.com"));
  });
});
