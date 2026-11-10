import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { invitations } from "../schema/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { MAX_AVATAR_LENGTH } from "./avatars.js";

/**
 * The app data the dashboard shows around the reports, through the real server: avatars of orgs,
 * sites and people, profiles, invitation links before they are accepted, and saved report metadata.
 */
let app: TestApp;
let orgId: string;
let siteId: string;

const bytes = (...values: number[]) => btoa(String.fromCharCode(...values, ...Array.from({ length: 24 }, (_, index) => index)));
const PNG = `data:image/png;base64,${bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)}`;
const WEBP = `data:image/webp;base64,${btoa(`RIFF\u0000\u0000\u0000\u0000WEBPVP8 ${"x".repeat(16)}`)}`;
const JPEG = `data:image/jpeg;base64,${bytes(0xff, 0xd8, 0xff, 0xe0)}`;

const inviteToken = () => /\/invite\/(\w+)/.exec(app.mail.at(-1)!.text)![1]!;

beforeAll(async () => {
  app = await startApp();
  await addUsers(
    app.db,
    { id: "olivia", email: "olivia@shop.test", name: "Olivia" },
    { id: "ken", email: "ken@shop.test", name: "Ken" },
    { id: "eve", email: "eve@elsewhere.test", name: "Eve" },
  );
  orgId = (await app.as("olivia").call("createOrg", { name: "Shop Co" })).id;
  siteId = (await app.as("olivia", orgId).call("createSite", { name: "Shop", domain: "shop.test" })).id;
}, 60_000);

afterAll(() => app?.close());

describe("avatars", () => {
  test("an org's avatar is set with updateOrg, listed by listMyOrgs, and removed with null", async () => {
    const owner = app.as("olivia", orgId);
    expect(await owner.call("updateOrg", { name: "Shop Company", avatar: WEBP })).toEqual({ id: orgId, name: "Shop Company", avatar: WEBP, role: "owner" });
    expect(await owner.call("listMyOrgs", {})).toEqual([{ id: orgId, name: "Shop Company", avatar: WEBP, role: "owner" }]);
    expect(await owner.call("renameOrg", { name: "Shop Co" })).toMatchObject({ name: "Shop Co", avatar: WEBP });
    expect(await owner.call("updateOrg", { avatar: null })).toMatchObject({ name: "Shop Co", avatar: null });
  });

  test("a site's avatar is set with updateSite and returned by listSites and getSite", async () => {
    const owner = app.as("olivia", orgId);
    expect(await owner.call("updateSite", { siteId, avatar: PNG })).toMatchObject({ name: "Shop", avatar: PNG });
    expect(await owner.call("listSites", {})).toMatchObject([{ id: siteId, avatar: PNG }]);
    expect(await owner.call("updateSite", { siteId, avatar: JPEG })).toMatchObject({ avatar: JPEG });
    expect(await owner.call("getSite", { siteId })).toMatchObject({ avatar: JPEG });
  });

  test("anything but a PNG, JPEG or WebP data URL within 100 KB is refused", async () => {
    const owner = app.as("olivia", orgId);
    const refused = [
      `data:image/svg+xml;base64,${btoa("<svg xmlns='http://www.w3.org/2000/svg'/>")}`,
      `data:image/png;base64,${bytes(0xff, 0xd8, 0xff, 0xe0)}`,
      "https://example.com/logo.png",
      `data:image/png;base64,${bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)}${"A".repeat(MAX_AVATAR_LENGTH)}`,
    ];
    for (const avatar of refused) {
      await expect(owner.call("updateSite", { siteId, avatar }), avatar.slice(0, 30)).rejects.toMatchObject({ code: "invalid_input" });
    }
    expect(await owner.call("getSite", { siteId })).toMatchObject({ avatar: JPEG });
  });
});

describe("profiles", () => {
  test("getProfile and updateProfile read and change your own name and image; members see them", async () => {
    const me = app.as("olivia");
    expect(await me.call("getProfile", {})).toMatchObject({ id: "olivia", name: "Olivia", email: "olivia@shop.test", image: null });
    const updated = await me.call("updateProfile", { name: "Olivia Lin", image: PNG });
    expect(updated).toMatchObject({ name: "Olivia Lin", image: PNG });
    expect(Number.isNaN(Date.parse(updated.createdAt))).toBe(false);
    expect(await app.as("olivia", orgId).call("listMembers", {})).toMatchObject([{ userId: "olivia", name: "Olivia Lin", image: PNG }]);
    await expect(me.call("updateProfile", { image: "data:text/html;base64,PGgxPg==" })).rejects.toMatchObject({ code: "invalid_input" });
  });

  test("an API key has no profile", async () => {
    const { secret } = await app.as("olivia", orgId).call("createApiKey", { name: "Agent", role: "viewer" });
    await expect(app.withKey(secret).call("getProfile", {})).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("invitation links", () => {
  test("getInvitation shows a valid invitation's org, sites and sender, and whether you are the invitee", async () => {
    await app.as("olivia", orgId).call("updateOrg", { avatar: WEBP });
    await app.as("olivia", orgId).call("inviteMember", { email: "Ken@shop.test", role: "admin" });
    const token = inviteToken();
    expect(await app.as("olivia", orgId).call("listInvitations", {})).toMatchObject([{ email: "ken@shop.test", invitedByName: "Olivia Lin" }]);

    const forKen = await app.as("ken").call("getInvitation", { token });
    expect(forKen).toEqual({
      status: "valid",
      email: "ken@shop.test",
      role: "admin",
      expiresAt: expect.any(String),
      org: { name: "Shop Co", avatar: WEBP },
      invitedByName: "Olivia Lin",
      sites: [{ name: "Shop", domain: "shop.test", avatar: JPEG }],
      signedInEmail: "ken@shop.test",
      emailMatches: true,
    });
    expect(await app.as("eve").call("getInvitation", { token })).toMatchObject({ status: "valid", signedInEmail: "eve@elsewhere.test", emailMatches: false });

    const signedOut = await app.fetch(
      new Request("http://app.test/_parlor/actions/getInvitation", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) }),
    );
    expect(((await signedOut.json()) as { data: unknown }).data).toEqual({ ...forKen, signedInEmail: null, emailMatches: false });

    await app.as("ken").call("acceptInvitation", { token });
    expect(await app.as("ken").call("getInvitation", { token })).toMatchObject({ status: "used", org: { name: "Shop Co" }, sites: [] });
  });

  test("an expired or unknown token says so and shows nothing of an org", async () => {
    await app.as("olivia", orgId).call("inviteMember", { email: "late@shop.test", role: "viewer" });
    const token = inviteToken();
    await app.db.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(invitations.email, "late@shop.test"));
    expect(await app.as("eve").call("getInvitation", { token })).toMatchObject({ status: "expired", email: "late@shop.test", sites: [] });
    expect(await app.as("eve").call("getInvitation", { token: "x".repeat(40) })).toEqual({
      status: "invalid",
      email: null,
      role: null,
      expiresAt: null,
      org: null,
      invitedByName: null,
      sites: [],
      signedInEmail: "eve@elsewhere.test",
      emailMatches: false,
    });
  });
});

describe("saved report metadata", () => {
  test("a report keeps a description and an org-wide pin, lists pinned first, and names who saved it", async () => {
    const admin = app.as("ken", orgId);
    const plain = await admin.call("saveReport", { siteId, name: "A plain report", definition: { range: { last: "7d" }, report: { kind: "trend", metrics: ["visitors"] } } });
    expect(plain).toMatchObject({ description: null, pinned: false, createdByName: "Ken" });
    const funnel = await admin.call("saveReport", {
      siteId,
      name: "Signup funnel",
      description: "From the home page to signup",
      pinned: true,
      definition: { range: { last: "30d" }, report: { kind: "funnel", steps: [{ match: { kind: "pageview", path: "/" } }, { match: { kind: "event", event: "signup" } }] } },
    });
    expect(funnel).toMatchObject({ name: "Signup funnel", description: "From the home page to signup", pinned: true, createdByName: "Ken" });
    expect(funnel.createdAt).toBe(funnel.updatedAt);

    const viewer = app.as("olivia", orgId);
    expect((await viewer.call("listReports", { siteId })).map((report) => [report.name, report.pinned])).toEqual([
      ["Signup funnel", true],
      ["A plain report", false],
    ]);

    const unpinned = await admin.call("pinReport", { siteId, reportId: funnel.id, pinned: false });
    expect(unpinned).toMatchObject({ pinned: false, updatedAt: funnel.updatedAt });
    expect((await viewer.call("listReports", { siteId })).map((report) => report.name)).toEqual(["A plain report", "Signup funnel"]);

    expect(await admin.call("updateReport", { siteId, reportId: funnel.id, description: "  ", pinned: true })).toMatchObject({ description: null, pinned: true });
  });
});

describe("site links", () => {
  test("a site resolves to the organization of its own that holds it, and to nothing for anyone else", async () => {
    const second = (await app.as("olivia").call("createOrg", { name: "Second Co" })).id;
    const elsewhere = (await app.as("olivia", second).call("createSite", { name: "Second", domain: "second.test" })).id;
    expect(await app.as("olivia", orgId).call("siteOrg", { siteId: elsewhere })).toEqual({ orgId: second });
    expect(await app.as("olivia", second).call("siteOrg", { siteId })).toEqual({ orgId });
    await expect(app.as("eve").call("siteOrg", { siteId })).rejects.toMatchObject({ code: "not_found" });
    await app.as("olivia", second).call("deleteSite", { siteId: elsewhere });
    await expect(app.as("olivia", orgId).call("siteOrg", { siteId: elsewhere })).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("pinned goals", () => {
  test("the overview pins any number of goals, in the order given", async () => {
    const owner = app.as("olivia", orgId);
    const ids: string[] = [];
    for (const event of ["a", "b", "c", "d", "e"]) ids.push((await owner.call("createGoal", { siteId, name: `Goal ${event}`, match: { kind: "event", event } })).id);
    const pinned = [...ids].reverse();
    expect(await owner.call("pinGoals", { siteId, goalIds: pinned })).toMatchObject({ pinnedGoals: pinned });
  });
});
