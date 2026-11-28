import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { eq } from "drizzle-orm";

import { billingAccounts } from "../schema/index.js";
import type { OrgId } from "../tenancy/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { publishOrgEmbeds } from "./embeds.js";

/**
 * 分享與嵌入 through the real server: the site's accent color, embeds behind ids (one id per kind
 * and options), share links with their image, the public routes the edge proxies read, and who may
 * publish.
 */
let app: TestApp;
let orgId: string;
let siteId: string;
const TOKEN = "embed-test-token";
/** A 1x1 PNG. */
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

beforeAll(async () => {
  process.env.EMBED_TOKEN = TOKEN;
  app = await startApp({ analytics: { run: async () => [] } });
  await addUsers(app.db, { id: "olivia", email: "olivia@shop.test", name: "Olivia" }, { id: "vera", email: "vera@shop.test", name: "Vera" });
  orgId = (await app.as("olivia").call("createOrg", { name: "Shop Co" })).id;
  siteId = (await app.as("olivia", orgId).call("createSite", { name: "森森選物", domain: "senlife.tw" })).id;
  await app.as("olivia", orgId).call("inviteMember", { email: "vera@shop.test", role: "viewer" });
  const token = /\/invite\/(\w+)/.exec(app.mail.at(-1)!.text)![1]!;
  await app.as("vera").call("acceptInvitation", { token });
}, 60_000);

afterAll(() => app?.close());

const get = (path: string, token: string | null = TOKEN) =>
  app.fetch(new Request(`http://localhost/_parlor/tallyo${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }));

describe("embeds", () => {
  test("a site starts in Tallyo's green, with the embed script on the collector and share pages on the website", async () => {
    const settings = await app.as("vera", orgId).call("getEmbedSettings", { siteId });
    expect(settings).toEqual({ accent: "#2F6B55", mark: false, site: { name: "森森選物", domain: "senlife.tw" }, avatar: null, scriptUrl: "https://t.gettallyo.com/w.js", shareOrigin: "https://gettallyo.com" });
  });

  test("the settings carry the site's avatar, for the share card", async () => {
    const { avatar } = await app.as("olivia", orgId).call("updateSite", { siteId, avatar: PNG });
    expect(avatar).toMatch(/^\/_parlor\/tallyo\/avatars\/site\//);
    expect((await app.as("vera", orgId).call("getEmbedSettings", { siteId })).avatar).toBe(avatar);
    await app.as("olivia", orgId).call("updateSite", { siteId, avatar: null });
  });

  test("an admin sets the accent, stored in capitals; a viewer cannot", async () => {
    const owner = app.as("olivia", orgId);
    expect((await owner.call("setEmbedAccent", { siteId, accent: "#8a5a3b" })).accent).toBe("#8A5A3B");
    expect((await app.as("vera", orgId).call("getEmbedSettings", { siteId })).accent).toBe("#8A5A3B");
    await expect(owner.call("setEmbedAccent", { siteId, accent: "brown" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(app.as("vera", orgId).call("setEmbedAccent", { siteId, accent: "#000000" })).rejects.toMatchObject({ code: "not_found" });
  });

  test("the same kind and options keep one id, in any order and with repeats; other options get another", async () => {
    const owner = app.as("olivia", orgId);
    const first = await owner.call("createEmbed", { siteId, spec: { kind: "dashboard", options: { range: "30d", metrics: ["revenue", "visitors", "visitors"] } } });
    const again = await owner.call("createEmbed", { siteId, spec: { kind: "dashboard", options: { metrics: ["visitors", "revenue"], range: "30d" } } });
    const other = await owner.call("createEmbed", { siteId, spec: { kind: "dashboard", options: { range: "7d", metrics: ["visitors", "revenue"] } } });
    expect(first.id).toMatch(/^emb_[A-Za-z0-9]{16}$/);
    expect(JSON.parse(app.kv.get(`emb:${first.id}`)!)).toEqual({ v: 1, accent: "#8A5A3B", mark: false });
    expect(again.id).toBe(first.id);
    expect(other.id).not.toBe(first.id);
    await expect(app.as("vera", orgId).call("createEmbed", { siteId, spec: { kind: "pulse", options: { range: "30m", metric: "views" } } })).rejects.toMatchObject({ code: "not_found" });
  });

  test("a new accent is published to every placed embed at once, so the edge draws it without waiting for the cache", async () => {
    const owner = app.as("olivia", orgId);
    const { id } = await owner.call("createEmbed", { siteId, spec: { kind: "heatmap", options: { range: "26w", metric: "visitors" } } });
    await owner.call("setEmbedAccent", { siteId, accent: "#3F6FB5" });
    expect(JSON.parse(app.kv.get(`emb:${id}`)!)).toEqual({ v: 1, accent: "#3F6FB5", mark: false });
    await owner.call("setEmbedAccent", { siteId, accent: "#8A5A3B" });
  });

  test("the public route answers an embed's payload with how long the edge may keep it, only with the token", async () => {
    const { id } = await app.as("olivia", orgId).call("createEmbed", { siteId, spec: { kind: "online", options: { scope: "page", text: "", hideWhenEmpty: true } } });
    const response = await get(`/embeds/${id}?path=/products/a`);
    expect(response.status).toBe(200);
    expect(response.headers.get("x-tallyo-ttl")).toBe("30");
    expect(response.headers.get("x-tallyo-vary-path")).toBe("1");
    expect(await response.json()).toEqual({
      kind: "online",
      options: { scope: "page", text: "", hideWhenEmpty: true },
      data: { visitors: 0 },
      site: { name: "森森選物", domain: "senlife.tw" },
      accent: "#8A5A3B",
      mark: false,
    });
    expect((await get(`/embeds/${id}`, null)).status).toBe(401);
    expect((await get(`/embeds/${id}`, "wrong")).status).toBe(401);
    expect((await get("/embeds/emb_doesnotexist01")).status).toBe(404);
    expect((await get("/embeds/not-an-id")).status).toBe(404);
  });

  test("a share link keeps its image; its page reads the site and the image by id", async () => {
    const { id } = await app.as("olivia", orgId).call("createShareLink", { siteId, spec: { kind: "heatmap", options: { range: "1y", metric: "visits" } }, image: PNG });
    expect(id).toMatch(/^shr_/);
    const meta = await get(`/shares/${id}`);
    expect(await meta.json()).toMatchObject({ id, kind: "heatmap", site: { name: "森森選物", domain: "senlife.tw" } });
    const image = await get(`/shares/${id}/image`);
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await image.arrayBuffer()).slice(0, 4)).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    expect((await get("/shares/shr_missing000001")).status).toBe(404);
    await expect(app.as("olivia", orgId).call("createShareLink", { siteId, spec: { kind: "heatmap", options: { range: "1y", metric: "visits" } }, image: "data:text/html;base64,PGI+" })).rejects.toMatchObject({ code: "invalid_input" });
  });

  test("on the Free plan widgets carry the Tallyo mark, in the payload and at the edge; a paid plan drops it for every placed embed", async () => {
    const viewer = app.as("vera", orgId);
    const onPlan = async (planId: "free" | "starter") => {
      await app.db.update(billingAccounts).set({ planId }).where(eq(billingAccounts.scope, `org:${orgId}`));
      await publishOrgEmbeds(app.db, orgId as OrgId);
    };
    const spec = { kind: "pulse", options: { range: "24h", metric: "visitors" } } as const;
    const { id } = await app.as("olivia", orgId).call("createEmbed", { siteId, spec });
    await onPlan("free");
    expect(JSON.parse(app.kv.get(`emb:${id}`)!)).toEqual({ v: 1, accent: "#8A5A3B", mark: true });
    expect(await viewer.call("getWidgetData", { siteId, spec })).toMatchObject({ mark: true });
    await onPlan("starter");
    expect(JSON.parse(app.kv.get(`emb:${id}`)!)).toEqual({ v: 1, accent: "#8A5A3B", mark: false });
    expect(await viewer.call("getWidgetData", { siteId, spec })).toMatchObject({ mark: false });
  });
});
