import { afterAll, beforeAll, describe, expect, test } from "vitest";

import type { LinkNamespace, LinkRoute } from "../ingest/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";

/**
 * Links through the real server: the short links an admin creates and what the link Worker can read
 * from KV for them, the UTM URLs saved without one, and what is refused (destinations off the site,
 * unsafe ones, taken codes).
 */
let app: TestApp;
let orgId: string;
let siteId: string;
const flagged = new Set<string>();

beforeAll(async () => {
  app = await startApp({
    analytics: { run: async () => [] },
    linkSafety: { check: async (url) => (flagged.has(new URL(url).hostname) ? { safe: false, threats: ["SOCIAL_ENGINEERING"] } : { safe: true }) },
  });
  await addUsers(app.db, { id: "olivia", email: "olivia@shop.test", name: "Olivia" });
  orgId = (await app.as("olivia").call("createOrg", { name: "Shop Co" })).id;
  siteId = (await app.as("olivia", orgId).call("createSite", { name: "Shop", domain: "www.senshop.tw" })).id;
}, 60_000);

afterAll(() => app?.close());

const route = (code: string) => JSON.parse(app.kv.get(`lnk:${siteId}/${code}`)!) as LinkRoute;
const namespace = (code: string) => JSON.parse(app.kv.get(`lns:${code}`)!) as LinkNamespace;

describe("links", () => {
  test("the first link gives the site a code from its domain and publishes its route with the UTM and its id", async () => {
    const owner = app.as("olivia", orgId);
    const before = await owner.call("listLinks", { siteId });
    expect(before).toMatchObject({ shortBase: "https://tallyo.link/senshop", siteCode: null, suggestedSiteCode: "senshop", links: [] });

    const link = await owner.call("createLink", {
      siteId,
      name: "Mia 雙 11 限動",
      destination: "/collections/double11?ref=ig",
      tags: ["Mia", " 雙 11 ", "mia"],
      code: "mia-1111",
      utm: { source: "Instagram", medium: "influencer", campaign: "Double 11" },
    });
    expect(link).toMatchObject({
      name: "Mia 雙 11 限動",
      code: "mia-1111",
      shortUrl: "https://tallyo.link/senshop/mia-1111",
      destination: "https://www.senshop.tw/collections/double11?ref=ig",
      tags: ["Mia", "雙 11"],
      utm: { source: "instagram", medium: "influencer", campaign: "double_11" },
      url: "https://www.senshop.tw/collections/double11?ref=ig&utm_source=instagram&utm_medium=influencer&utm_campaign=double_11",
      savedBy: "Olivia",
      blocked: null,
    });
    expect(namespace("senshop")).toEqual({ v: 1, siteId });
    expect(route("mia-1111")).toMatchObject({ v: 1, linkId: link.id, target: `${link.url}&_tl=${link.id}`, blocked: false });

    const after = await owner.call("listLinks", { siteId });
    expect(after.siteCode).toBe("senshop");
    expect(after.tags).toEqual(["Mia", "雙 11"]);
  });

  test("a code is generated when none is given, and only a campaign adds a default source", async () => {
    const owner = app.as("olivia", orgId);
    const link = await owner.call("createLink", { siteId, name: "Mia 個人簡介", destination: "https://shop.senshop.tw/", tags: ["Mia"], utm: { campaign: "bio" } });
    expect(link.code).toMatch(/^[a-z0-9]{6}$/);
    expect(new URL(route(link.code!).target).searchParams.toString()).toBe(`utm_campaign=bio&utm_source=tallyo&utm_medium=link&_tl=${link.id}`);
    expect((await owner.call("listLinks", { siteId })).tags).toEqual(["Mia", "雙 11"]);
  });

  test("a UTM URL is saved without a short link, once per destination and UTM, and its values are offered again", async () => {
    const owner = app.as("olivia", orgId);
    const saved = await owner.call("saveUtmLink", {
      siteId,
      destination: "/collections/winter",
      utm: { source: "Newsletter", medium: "email", campaign: "Winter Sale" },
      tags: ["電子報"],
    });
    expect(saved).toMatchObject({
      name: null,
      code: null,
      shortUrl: null,
      url: "https://www.senshop.tw/collections/winter?utm_source=newsletter&utm_medium=email&utm_campaign=winter_sale",
      tags: ["電子報"],
    });
    expect([...app.kv.values()].some((value) => value.includes(saved.id))).toBe(false);

    const again = await owner.call("saveUtmLink", { siteId, destination: "https://www.senshop.tw/collections/winter", utm: { source: "newsletter", medium: "email", campaign: "winter_sale" }, tags: ["冬季"] });
    expect(again).toMatchObject({ id: saved.id, tags: ["電子報", "冬季"] });
    const racing = await Promise.all([1, 2, 3].map(() => owner.call("saveUtmLink", { siteId, destination: "/collections/winter", utm: { source: "newsletter", medium: "email", campaign: "WINTER SALE" } })));
    expect(new Set(racing.map((item) => item.id))).toEqual(new Set([saved.id]));

    const list = await owner.call("listLinks", { siteId });
    expect(list.links[0]?.id).toBe(saved.id);
    expect(list.links.filter((item) => item.code === null)).toHaveLength(1);
    expect(list.utmValues).toMatchObject({ source: ["instagram", "newsletter"], medium: ["email", "influencer"], campaign: ["bio", "double_11", "winter_sale"] });

    await expect(owner.call("saveUtmLink", { siteId, destination: "https://evil.example/", utm: { source: "a", medium: "b", campaign: "c" } })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(owner.call("saveUtmLink", { siteId, destination: "/", utm: { source: "a", medium: "", campaign: "c" } })).rejects.toMatchObject({ code: "invalid_input" });
  });

  test("a destination off the site, or on a safety list, is refused; a taken code too", async () => {
    const owner = app.as("olivia", orgId);
    await expect(owner.call("createLink", { siteId, name: "x", destination: "https://evil.example/login" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(owner.call("createLink", { siteId, name: "x", destination: "javascript:alert(1)" })).rejects.toMatchObject({ code: "invalid_input" });
    flagged.add("promo.senshop.tw");
    await expect(owner.call("createLink", { siteId, name: "x", destination: "https://promo.senshop.tw/win" })).rejects.toMatchObject({
      code: "invalid_input",
      message: expect.stringContaining("SOCIAL_ENGINEERING"),
    });
    await expect(owner.call("createLink", { siteId, name: "x", destination: "/", code: "mia-1111" })).rejects.toMatchObject({ code: "invalid_input" });
    expect(await owner.call("checkLinkCode", { siteId, code: "mia-1111" })).toEqual({ available: false, reason: "taken" });
    expect(await owner.call("checkLinkCode", { siteId, code: "Mia 1111" })).toEqual({ available: false, reason: "invalid" });
    expect(await owner.call("checkLinkCode", { siteId, code: "line-1111" })).toEqual({ available: true, reason: null });
  });

  test("changing a link republishes its route under the same short URL; archiving keeps it redirecting", async () => {
    const owner = app.as("olivia", orgId);
    const [link] = (await owner.call("listLinks", { siteId })).links.filter((item) => item.code === "mia-1111");
    const changed = await owner.call("updateLink", { siteId, linkId: link!.id, destination: "/collections/sale", tags: ["網紅"], utm: {} });
    expect(changed).toMatchObject({ shortUrl: "https://tallyo.link/senshop/mia-1111", destination: "https://www.senshop.tw/collections/sale", tags: ["網紅"] });
    expect(route("mia-1111").target).toBe(`https://www.senshop.tw/collections/sale?_tl=${link!.id}`);

    await owner.call("archiveLink", { siteId, linkId: link!.id });
    expect((await owner.call("listLinks", { siteId })).links.map((item) => item.code)).not.toContain("mia-1111");
    expect((await owner.call("listLinks", { siteId, archived: true })).links.map((item) => item.code)).toEqual(["mia-1111"]);
    expect(route("mia-1111").target).toContain("/collections/sale");
    await owner.call("restoreLink", { siteId, linkId: link!.id });
  });

  test("deleting a link removes its route, its UTM entry and its code, and leaves other links alone", async () => {
    const owner = app.as("olivia", orgId);
    const doomed = await owner.call("createLink", { siteId, name: "Doomed", destination: "/products/tea", code: "doomed", utm: { source: "wechat", medium: "mp", campaign: "spring" } });
    const kept = await owner.call("saveUtmLink", { siteId, destination: "/products/tea", utm: { source: "xhs", medium: "social", campaign: "spring" } });
    expect(route("doomed").linkId).toBe(doomed.id);

    expect(await owner.call("deleteLink", { siteId, linkId: doomed.id })).toEqual({ deleted: doomed.id });
    expect(app.kv.get(`lnk:${siteId}/doomed`)).toBeUndefined();
    const after = await owner.call("listLinks", { siteId });
    expect(after.links.map((item) => item.id)).not.toContain(doomed.id);
    expect(after.links.map((item) => item.id)).toContain(kept.id);
    expect(after.utmValues.source).not.toContain("wechat");
    expect((await owner.call("listLinks", { siteId, archived: true })).links.map((item) => item.id)).not.toContain(doomed.id);
    expect(await owner.call("checkLinkCode", { siteId, code: "doomed" })).toEqual({ available: true, reason: null });
    await expect(owner.call("deleteLink", { siteId, linkId: doomed.id })).rejects.toMatchObject({ code: "not_found" });

    expect(await owner.call("deleteLink", { siteId, linkId: kept.id })).toEqual({ deleted: kept.id });
    expect((await owner.call("listLinks", { siteId })).links.map((item) => item.id)).not.toContain(kept.id);
  });

  test("renaming the site's code keeps every earlier code as an alias; reserved, malformed and taken codes are refused", async () => {
    const owner = app.as("olivia", orgId);
    expect(await owner.call("updateSiteLinkCode", { siteId, code: "sen" })).toEqual({ code: "sen" });
    expect(namespace("sen")).toEqual({ v: 1, siteId });
    expect(namespace("senshop")).toEqual({ v: 1, siteId });
    const list = await owner.call("listLinks", { siteId });
    expect(list.siteCode).toBe("sen");
    expect(list.links.find((item) => item.code === "mia-1111")?.shortUrl).toBe("https://tallyo.link/sen/mia-1111");
    await expect(owner.call("updateSiteLinkCode", { siteId, code: "admin" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(owner.call("updateSiteLinkCode", { siteId, code: "-x-" })).rejects.toMatchObject({ code: "invalid_input" });

    const other = (await owner.call("createSite", { name: "Other", domain: "other.test" })).id;
    await owner.call("createLink", { siteId: other, name: "o", destination: "/" });
    await expect(owner.call("updateSiteLinkCode", { siteId: other, code: "senshop" })).rejects.toMatchObject({ code: "invalid_input" });
    expect(await owner.call("updateSiteLinkCode", { siteId, code: "senshop" })).toEqual({ code: "senshop" });
    expect((await owner.call("listLinks", { siteId })).siteCode).toBe("senshop");
  });

  test("a site holds at most five codes and may always switch back to one it held, so renames cannot use the namespace up", async () => {
    const owner = app.as("olivia", orgId);
    const site = (await owner.call("createSite", { name: "Capped", domain: "capped.test" })).id;
    await owner.call("createLink", { siteId: site, name: "c", destination: "/" });
    for (const code of ["capped-b", "capped-c", "capped-d", "capped-e"]) await owner.call("updateSiteLinkCode", { siteId: site, code });
    await expect(owner.call("updateSiteLinkCode", { siteId: site, code: "capped-f" })).rejects.toMatchObject({ code: "forbidden" });
    expect(await owner.call("updateSiteLinkCode", { siteId: site, code: "capped" })).toEqual({ code: "capped" });
    expect(namespace("capped-e")).toEqual({ v: 1, siteId: site });
  });
});
