import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import type { LinkHost } from "../ingest/index.js";
import { type CustomHostname, type CustomHostnames, HostnameRefused, sweepLinkDomains } from "../links/index.js";
import { platform } from "../platform/index.js";
import { createTallyo } from "../sdk/server.js";
import { billingAccounts, linkDomains, sites } from "../schema/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";

/**
 * Sites' own short-link domains through the real server, with Cloudflare's custom hostnames
 * recorded in memory: setting one and the DNS records it asks for, what is refused, the short URLs
 * moving to it once Cloudflare reports it active, removing it, and the minute sweep taking it away
 * when the plan or the site no longer allows it.
 */
const cloudflare = {
  hostnames: new Map<string, { hostname: string; state: CustomHostname }>(),
  registrations: 0,
  refuse: null as string | null,
  deleted: [] as string[],
  txt: new Map<string, string>(),
  /** The domain's DNS points at Tallyo, so Cloudflare issues the certificate. */
  activate(hostname: string) {
    for (const entry of this.hostnames.values()) if (entry.hostname === hostname) entry.state = { ...entry.state, status: "active", problem: null };
  },
  /** The domain's owner adds the TXT record the registration asks for. */
  prove(hostname: string) {
    for (const { state } of this.hostnames.values()) if (state.ownership?.name === `_cf-custom-hostname.${hostname}`) this.txt.set(state.ownership.name, state.ownership.value);
  },
};

const fakeHostnames: CustomHostnames = {
  create: async (hostname) => {
    if (cloudflare.refuse) throw new HostnameRefused(cloudflare.refuse);
    const id = `cf_${hostname}`;
    cloudflare.registrations += 1;
    const state: CustomHostname = { id, status: "pending", problem: null, ownership: { name: `_cf-custom-hostname.${hostname}`, value: `0f1e2d3c-${cloudflare.registrations}` } };
    cloudflare.hostnames.set(id, { hostname, state });
    return state;
  },
  get: async (id) => cloudflare.hostnames.get(id)?.state ?? null,
  delete: async (id) => {
    cloudflare.deleted.push(id);
    cloudflare.hostnames.delete(id);
  },
  ownershipVisible: async ({ name, value }) => cloudflare.txt.get(name) === value,
};

const tallyo = { site: undefined as string | undefined };

let app: TestApp;
let orgId: string;
let siteId: string;
let otherSiteId: string;
const scope = () => `org:${orgId}`;

beforeAll(async () => {
  app = await startApp({
    analytics: { run: async () => [] },
    linkSafety: { check: async () => ({ safe: true }) },
    linkHostnames: fakeHostnames,
    selfTracking: {
      ...createTallyo({ key: undefined }),
      get site() {
        return tallyo.site;
      },
    },
  });
  await addUsers(app.db, { id: "olivia", email: "olivia@shop.test", name: "Olivia" });
  orgId = (await app.as("olivia").call("createOrg", { name: "Shop Co" })).id;
  const owner = app.as("olivia", orgId);
  siteId = (await owner.call("createSite", { name: "Shop", domain: "www.senshop.tw" })).id;
  otherSiteId = (await owner.call("createSite", { name: "Blog", domain: "blog.test" })).id;
  await owner.call("createLink", { siteId, name: "Mia", destination: "/sale", code: "mia" });
}, 60_000);

afterAll(() => app?.close());

beforeEach(async () => {
  cloudflare.refuse = null;
  cloudflare.deleted = [];
  cloudflare.txt.clear();
  await app.db.update(billingAccounts).set({ planId: "trial", status: "trialing" }).where(eq(billingAccounts.scope, scope()));
});

const hostEntry = (hostname: string) => {
  const raw = app.kv.get(`lhost:${hostname}`);
  return raw === undefined ? undefined : (JSON.parse(raw) as LinkHost);
};

describe("link domains", () => {
  test("a subdomain asks for a CNAME and a TXT record, and serves links, published to the edge, only once Cloudflare is active and the TXT record is seen", async () => {
    const owner = app.as("olivia", orgId);
    expect(await owner.call("getLinkDomain", { siteId })).toEqual({ domain: null, available: true, planLabel: "Trial", target: "cname.tallyo.link" });

    const set = await owner.call("setLinkDomain", { siteId, hostname: "https://Go.SenShop.tw/" });
    expect(set.domain).toMatchObject({
      hostname: "go.senshop.tw",
      apex: false,
      status: "pending",
      problem: null,
      verified: false,
      records: [
        { type: "CNAME", host: "go", name: "go.senshop.tw", value: "cname.tallyo.link" },
        { type: "TXT", host: "_cf-custom-hostname.go", name: "_cf-custom-hostname.go.senshop.tw", value: expect.stringMatching(/^0f1e2d3c-/) },
      ],
      activatedAt: null,
      expiresAt: new Date(new Date(set.domain!.createdAt).getTime() + 7 * 24 * 3_600_000).toISOString(),
    });
    expect(hostEntry("go.senshop.tw")).toBeUndefined();
    expect((await owner.call("listLinks", { siteId })).links[0]?.shortUrl).toBe("https://tallyo.link/senshop/mia");

    expect((await owner.call("checkLinkDomain", { siteId })).domain?.status).toBe("pending");
    cloudflare.activate("go.senshop.tw");
    expect((await owner.call("checkLinkDomain", { siteId })).domain).toMatchObject({ status: "pending", verified: false });
    expect(hostEntry("go.senshop.tw")).toBeUndefined();
    cloudflare.prove("go.senshop.tw");
    const active = await owner.call("checkLinkDomain", { siteId });
    expect(active.domain).toMatchObject({ status: "active", verified: true, activatedAt: expect.any(String), expiresAt: null });
    expect(hostEntry("go.senshop.tw")).toEqual({ v: 1, siteId, home: "https://www.senshop.tw" });

    const list = await owner.call("listLinks", { siteId });
    expect(list.shortBase).toBe("https://go.senshop.tw");
    expect(list.links[0]?.shortUrl).toBe("https://go.senshop.tw/mia");
    const created = await owner.call("createLink", { siteId, name: "Leo", destination: "/new", code: "leo" });
    expect(created.shortUrl).toBe("https://go.senshop.tw/leo");

    expect(await owner.call("setLinkDomain", { siteId, hostname: "go.senshop.tw" })).toMatchObject({ domain: { hostname: "go.senshop.tw", status: "active" } });
    await expect(owner.call("setLinkDomain", { siteId, hostname: "links.senshop.tw" })).rejects.toMatchObject({ code: "invalid_input", message: expect.stringContaining("go.senshop.tw") });

    const removed = await owner.call("removeLinkDomain", { siteId });
    expect(removed.domain).toBeNull();
    expect(cloudflare.deleted).toEqual(["cf_go.senshop.tw"]);
    expect(hostEntry("go.senshop.tw")).toBeUndefined();
    expect((await owner.call("listLinks", { siteId })).links.find((link) => link.code === "mia")?.shortUrl).toBe("https://tallyo.link/senshop/mia");
  });

  test("an apex asks for an ALIAS and the TXT record that proves ownership", async () => {
    const owner = app.as("olivia", orgId);
    const set = await owner.call("setLinkDomain", { siteId: otherSiteId, hostname: "sen.sh" });
    expect(set.domain).toMatchObject({
      hostname: "sen.sh",
      apex: true,
      records: [
        { type: "ALIAS", host: "@", name: "sen.sh", value: "cname.tallyo.link" },
        { type: "TXT", host: "_cf-custom-hostname", name: "_cf-custom-hostname.sen.sh", value: expect.stringMatching(/^0f1e2d3c-/) },
      ],
    });
    await owner.call("removeLinkDomain", { siteId: otherSiteId });
  });

  test("a domain is refused when malformed, the site's own, Tallyo's (outside Tallyo's own site), held by another site, or refused by Cloudflare; a viewer's key cannot even see the action", async () => {
    const owner = app.as("olivia", orgId);
    await expect(owner.call("setLinkDomain", { siteId, hostname: "not a domain" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(owner.call("setLinkDomain", { siteId, hostname: "senshop.tw" })).rejects.toMatchObject({ code: "invalid_input", message: expect.stringContaining("go.senshop.tw") });
    await expect(owner.call("setLinkDomain", { siteId, hostname: "tallyo.link" })).rejects.toMatchObject({ code: "invalid_input" });

    await owner.call("setLinkDomain", { siteId: otherSiteId, hostname: "go.blog.test" });
    await expect(owner.call("setLinkDomain", { siteId, hostname: "go.blog.test" })).rejects.toMatchObject({ code: "invalid_input", message: expect.stringContaining("另一個網站") });
    await owner.call("removeLinkDomain", { siteId: otherSiteId });

    await expect(owner.call("setLinkDomain", { siteId: otherSiteId, hostname: "go.gettallyo.com" })).rejects.toMatchObject({ code: "invalid_input" });
    tallyo.site = (await owner.call("getSite", { siteId: otherSiteId })).publicKey;
    expect((await owner.call("setLinkDomain", { siteId: otherSiteId, hostname: "go.gettallyo.com" })).domain).toMatchObject({ hostname: "go.gettallyo.com" });
    await expect(owner.call("setLinkDomain", { siteId, hostname: "links.gettallyo.com" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(owner.call("setLinkDomain", { siteId: otherSiteId, hostname: "go.tallyo.link" })).rejects.toMatchObject({ code: "invalid_input" });
    await owner.call("removeLinkDomain", { siteId: otherSiteId });
    tallyo.site = undefined;

    cloudflare.refuse = "Custom hostname does not resolve";
    await expect(owner.call("setLinkDomain", { siteId, hostname: "go.example.com" })).rejects.toMatchObject({ code: "invalid_input", message: expect.stringContaining("Custom hostname does not resolve") });
    expect(await app.db.select().from(linkDomains)).toEqual([]);

    const { secret } = await owner.call("createApiKey", { name: "Reader", role: "viewer" });
    const viewer = app.withKey(secret, orgId);
    expect(await viewer.call("getLinkDomain", { siteId })).toMatchObject({ domain: null });
    await expect(viewer.call("setLinkDomain", { siteId, hostname: "go.example.com" })).rejects.toMatchObject({ code: "not_found" });
  });

  test("Free and Starter have no custom domain; moving to one removes the domain at the next sweep", async () => {
    const owner = app.as("olivia", orgId);
    await owner.call("setLinkDomain", { siteId, hostname: "go.senshop.tw" });
    cloudflare.activate("go.senshop.tw");
    cloudflare.prove("go.senshop.tw");
    await owner.call("checkLinkDomain", { siteId });

    await app.db.update(billingAccounts).set({ planId: "growth", status: "active" }).where(eq(billingAccounts.scope, scope()));
    expect(await sweepLinkDomains(app.db, platform())).toEqual({ removed: 0, checked: 0 });
    expect(hostEntry("go.senshop.tw")).toBeDefined();

    await app.db.update(billingAccounts).set({ planId: "starter" }).where(eq(billingAccounts.scope, scope()));
    expect(await owner.call("getLinkDomain", { siteId })).toMatchObject({ available: false, planLabel: "Starter", domain: { hostname: "go.senshop.tw" } });
    await expect(owner.call("setLinkDomain", { siteId: otherSiteId, hostname: "go.blog.test" })).rejects.toMatchObject({ code: "forbidden" });

    expect(await sweepLinkDomains(app.db, platform())).toEqual({ removed: 1, checked: 0 });
    expect(cloudflare.deleted).toEqual(["cf_go.senshop.tw"]);
    expect(hostEntry("go.senshop.tw")).toBeUndefined();
    expect(await owner.call("getLinkDomain", { siteId })).toMatchObject({ available: false, domain: null });
    expect((await owner.call("listLinks", { siteId })).links.find((link) => link.code === "mia")?.shortUrl).toBe("https://tallyo.link/senshop/mia");
  });

  test("a registration that never turned active is released after 7 days, so a claim made ahead of the owner frees the domain", async () => {
    const owner = app.as("olivia", orgId);
    await owner.call("setLinkDomain", { siteId, hostname: "go.senshop.tw" });
    cloudflare.activate("go.senshop.tw");
    const sixDaysAgo = new Date(Date.now() - 6 * 24 * 3_600_000);
    await app.db.update(linkDomains).set({ createdAt: sixDaysAgo, checkedAt: new Date() }).where(eq(linkDomains.siteId, siteId));
    expect(await sweepLinkDomains(app.db, platform())).toEqual({ removed: 0, checked: 0 });

    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 3_600_000);
    await app.db.update(linkDomains).set({ createdAt: eightDaysAgo }).where(eq(linkDomains.siteId, siteId));
    expect(await sweepLinkDomains(app.db, platform())).toEqual({ removed: 1, checked: 0 });
    expect(cloudflare.deleted).toEqual(["cf_go.senshop.tw"]);
    expect(hostEntry("go.senshop.tw")).toBeUndefined();
    expect((await owner.call("setLinkDomain", { siteId: otherSiteId, hostname: "go.senshop.tw" })).domain).toMatchObject({ hostname: "go.senshop.tw", status: "pending" });
    await owner.call("removeLinkDomain", { siteId: otherSiteId });
  });

  test("the sweep removes a deleted site's domain and checks pending ones as they come due", async () => {
    const owner = app.as("olivia", orgId);
    await owner.call("setLinkDomain", { siteId: otherSiteId, hostname: "go.blog.test" });
    expect(await sweepLinkDomains(app.db, platform())).toEqual({ removed: 0, checked: 0 });

    const twoMinutesAgo = new Date(Date.now() - 2 * 60_000);
    await app.db.update(linkDomains).set({ checkedAt: twoMinutesAgo }).where(eq(linkDomains.siteId, otherSiteId));
    cloudflare.activate("go.blog.test");
    cloudflare.prove("go.blog.test");
    expect(await sweepLinkDomains(app.db, platform())).toEqual({ removed: 0, checked: 1 });
    expect((await owner.call("getLinkDomain", { siteId: otherSiteId })).domain?.status).toBe("active");
    expect(hostEntry("go.blog.test")).toBeDefined();

    await app.db.update(sites).set({ deletedAt: new Date() }).where(eq(sites.id, otherSiteId));
    expect(await sweepLinkDomains(app.db, platform())).toEqual({ removed: 1, checked: 0 });
    expect(cloudflare.deleted).toEqual(["cf_go.blog.test"]);
    expect(await app.db.select().from(linkDomains)).toEqual([]);
  });
});
