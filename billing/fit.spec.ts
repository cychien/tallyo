import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { billingAccounts, sites } from "../schema/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";

/**
 * Moving to a smaller plan than the org's sites and members fit: owners must choose what to keep
 * before they can use the site tools, other members carry on, and after FIT_DAYS the choice is
 * made for them. Archived sites stop collecting and are restored by hand. Through the real server.
 */
const DAY = 86_400_000;
let app: TestApp;
let orgId: string;
const siteIds: string[] = [];

beforeAll(async () => {
  process.env.JOBS_SECRET = "jobs-secret";
  app = await startApp();
  await addUsers(
    app.db,
    { id: "owner", email: "owner@shop.test" },
    { id: "ken", email: "ken@shop.test" },
    { id: "amy", email: "amy@shop.test" },
    { id: "boss", email: "boss@other.test" },
  );
  orgId = (await app.as("owner").call("createOrg", { name: "Shop" })).id;
  for (let n = 1; n <= 7; n++) siteIds.push((await owner().call("createSite", { name: `Site ${n}`, domain: `site${n}.test` })).id);
  for (const [user, email] of [["ken", "ken@shop.test"], ["amy", "amy@shop.test"]] as const) {
    await owner().call("inviteMember", { email, role: "viewer" });
    await app.as(user).call("acceptInvitation", { token: inviteToken() });
  }
  await owner().call("inviteMember", { email: "late@shop.test", role: "viewer" });
}, 60_000);

afterAll(() => app?.close());

const owner = () => app.as("owner", orgId);
const inviteToken = () => /\/invite\/(\w+)/.exec(app.mail.at(-1)!.text)![1]!;
const onPlan = (scope: string, planId: "starter" | "growth") => app.db.update(billingAccounts).set({ planId }).where(eq(billingAccounts.scope, scope));
const minute = () => app.fetch(new Request("http://app.test/_parlor/tallyo/jobs/minute", { method: "POST", headers: { authorization: "Bearer jobs-secret" } }));
const collecting = (siteId: string) => app.db.select({ publicKey: sites.publicKey }).from(sites).where(eq(sites.id, siteId)).then(([row]) => JSON.parse(app.kv.get(`site:${row!.publicKey}`)!).collecting as boolean);

describe("an org over its new plan", () => {
  test("owners are refused the site tools until they choose; other members carry on", async () => {
    await onPlan(`org:${orgId}`, "starter");
    expect(await owner().call("getBilling", {})).toMatchObject({ fit: { over: true }, limits: { sites: { used: 7, max: 5 }, members: { used: 4, max: 2 } } });
    await expect(owner().call("getSite", { siteId: siteIds[0]! })).rejects.toMatchObject({ code: "forbidden", message: expect.stringContaining("Choose which to keep") });
    expect(await app.as("ken", orgId).call("getSite", { siteId: siteIds[0]! })).toMatchObject({ id: siteIds[0] });
    expect(await owner().call("listMembers", {})).toHaveLength(3);
  });

  test("the suggestion fits the plan and keeps the owner choosing", async () => {
    const fit = await owner().call("getPlanFit", {});
    expect(fit).toMatchObject({ over: true, plan: { id: "starter", maxSites: 5, maxMembers: 2 } });
    expect(fit.suggested.siteIds).toHaveLength(5);
    expect(fit.suggested.userIds[0]).toBe("owner");
    expect(fit.suggested.userIds.length + fit.suggested.invitationIds.length).toBe(2);
  });

  test("the server checks the choice again: too many, someone else's, or without yourself is refused", async () => {
    const fit = await owner().call("getPlanFit", {});
    const keep = { siteIds: siteIds.slice(0, 5), userIds: ["owner", "ken"], invitationIds: [] };
    await expect(owner().call("applyPlanFit", { ...keep, siteIds: siteIds.slice(0, 6) })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(owner().call("applyPlanFit", { ...keep, invitationIds: fit.invitations.map((invitation) => invitation.id) })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(owner().call("applyPlanFit", { ...keep, userIds: ["ken", "amy"] })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(owner().call("applyPlanFit", { ...keep, siteIds: ["site_notours000000"] })).rejects.toMatchObject({ code: "invalid_input" });
  });

  test("keeping archives the other sites, removes the other members (who are told) and revokes the other invitations", async () => {
    const sent = app.mail.length;
    expect(await owner().call("applyPlanFit", { siteIds: siteIds.slice(0, 5), userIds: ["owner", "ken"], invitationIds: [] })).toEqual({ archived: 2, removed: 1, revoked: 1, archivedGoals: 0 });
    expect(app.mail.slice(sent).map((mail) => mail.to)).toEqual([["amy@shop.test"]]);
    expect(await owner().call("getBilling", {})).toMatchObject({ fit: { over: false }, limits: { sites: { used: 5, max: 5 }, members: { used: 2, max: 2 } } });
    expect((await owner().call("listSites", {})).map((site) => site.id)).toEqual(siteIds.slice(0, 5));
    expect((await owner().call("listArchivedSites", {})).map((site) => site.id).sort()).toEqual(siteIds.slice(5).sort());
    expect(await owner().call("getSite", { siteId: siteIds[0]! })).toMatchObject({ id: siteIds[0] });
    await expect(owner().call("getSite", { siteId: siteIds[5]! })).rejects.toMatchObject({ code: "not_found", message: expect.stringContaining("archived") });
    expect(await collecting(siteIds[5]!)).toBe(false);
    expect(await collecting(siteIds[0]!)).toBe(true);
    await expect(owner().call("applyPlanFit", { siteIds: siteIds.slice(0, 5), userIds: ["owner"], invitationIds: [] })).rejects.toMatchObject({ code: "invalid_input" });
  });

  test("an archived site comes back only by hand, and only when the plan has room", async () => {
    await expect(owner().call("restoreSite", { siteId: siteIds[5]! })).rejects.toMatchObject({ code: "forbidden" });
    await onPlan(`org:${orgId}`, "growth");
    expect(await owner().call("listArchivedSites", {})).toHaveLength(2);
    await owner().call("restoreSite", { siteId: siteIds[5]! });
    expect(await owner().call("listArchivedSites", {})).toHaveLength(1);
    expect(await collecting(siteIds[5]!)).toBe(true);
  });

  test("an archived site can be deleted", async () => {
    await owner().call("deleteSite", { siteId: siteIds[6]! });
    expect(await owner().call("listArchivedSites", {})).toHaveLength(0);
  });
});

describe("when the owners do not choose", () => {
  test(`the owners are told once, and ${3} days later the suggestion is kept for them`, async () => {
    const other = (await app.as("boss").call("createOrg", { name: "Other" })).id;
    for (let n = 1; n <= 7; n++) await app.as("boss", other).call("createSite", { name: `Other ${n}`, domain: `other${n}.test` });
    await onPlan(`org:${other}`, "starter");
    await minute();
    await minute();
    expect(app.mail.filter((mail) => mail.subject.includes("請選出 Other")).map((mail) => mail.to)).toEqual([["boss@other.test"]]);
    const [account] = await app.db.select().from(billingAccounts).where(eq(billingAccounts.scope, `org:${other}`));
    expect(account?.overLimitSince).toBeInstanceOf(Date);
    await app.db.update(billingAccounts).set({ overLimitSince: new Date(Date.now() - 3 * DAY - 1000) }).where(eq(billingAccounts.scope, `org:${other}`));
    expect(await (await minute()).json()).toMatchObject({ fittedOrgs: 1 });
    expect(await app.as("boss", other).call("listSites", {})).toHaveLength(5);
    expect(await app.as("boss", other).call("listArchivedSites", {})).toHaveLength(2);
    expect(await app.as("boss", other).call("getBilling", {})).toMatchObject({ fit: { over: false, decideBy: null } });
    expect(app.mail.filter((mail) => mail.subject.includes("已調整 Other"))).toHaveLength(1);
  });
});

describe("goals past the plan's limit when the owners do not choose", () => {
  test("the owners are told it is the goals, and 3 days later each site keeps its pinned and oldest goals", async () => {
    await addUsers(app.db, { id: "blogger", email: "blogger@blog.test" });
    const blog = (await app.as("blogger").call("createOrg", { name: "Blog" })).id;
    const blogger = () => app.as("blogger", blog);
    const site = (await blogger().call("createSite", { name: "Blog", domain: "blog.test" })).id;
    const made = [];
    for (const name of ["訂閱電子報", "下載範本", "看完文章", "點擊贊助", "留言"]) made.push(await blogger().call("createGoal", { siteId: site, name, match: { kind: "event", event: `goal_${made.length}` } }));
    await blogger().call("pinGoals", { siteId: site, goalIds: [made[4]!.id] });
    await app.db.update(billingAccounts).set({ status: "free", planId: "free", trialEndsAt: null, periodEnd: new Date(Date.now() + 20 * DAY) }).where(eq(billingAccounts.scope, `org:${blog}`));
    await minute();
    await minute();
    const asked = app.mail.filter((mail) => mail.subject === "Tallyo：請選出 Blog 要保留的目標");
    expect(asked.map((mail) => mail.to)).toEqual([["blogger@blog.test"]]);
    expect(asked[0]!.text).toContain("Free 方案最多 2 個網站、1 位成員、每個網站 3 個目標，目前有 1 個網站、1 位成員、目標最多的網站有 5 個目標");
    await app.db.update(billingAccounts).set({ overLimitSince: new Date(Date.now() - 3 * DAY - 1000) }).where(eq(billingAccounts.scope, `org:${blog}`));
    expect(await (await minute()).json()).toMatchObject({ fittedOrgs: 1 });
    expect((await blogger().call("listGoals", { siteId: site })).map((goal) => goal.name)).toEqual(["訂閱電子報", "下載範本", "留言"]);
    expect((await blogger().call("listGoals", { siteId: site, archived: true })).map((goal) => goal.name)).toEqual(["看完文章", "點擊贊助"]);
    expect((await blogger().call("getSite", { siteId: site })).pinnedGoals).toEqual([made[4]!.id]);
    const adjusted = app.mail.filter((mail) => mail.subject === "Tallyo：已調整 Blog 的目標");
    expect(adjusted).toHaveLength(1);
    expect(adjusted[0]!.text).toContain("封存的目標：看完文章、點擊贊助");
    expect(adjusted[0]!.text).toContain("可以在「事件與目標」還原");
  });
});
