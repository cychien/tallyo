import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { billingAccounts, links } from "../schema/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { PLANS } from "./plans.js";

/** Each plan caps the org's live sites and its members (pending invitations included); Scale has no cap. The trial has Growth's. Free also caps short links. */
let app: TestApp;
let orgId: string;

beforeAll(async () => {
  app = await startApp({ analytics: { run: async () => [] } });
  await addUsers(app.db, { id: "owner", email: "owner@shop.test" }, { id: "ken", email: "ken@shop.test" }, { id: "amy", email: "amy@shop.test" }, { id: "solo", email: "solo@blog.test" });
  orgId = (await app.as("owner").call("createOrg", { name: "Shop" })).id;
}, 60_000);

afterAll(() => app?.close());

const owner = () => app.as("owner", orgId);
const onPlan = (planId: "free" | "starter" | "growth" | "scale") => app.db.update(billingAccounts).set({ planId }).where(eq(billingAccounts.scope, `org:${orgId}`));
const inviteToken = () => /\/invite\/(\w+)/.exec(app.mail.at(-1)!.text)![1]!;
const addSite = (n: number) => owner().call("createSite", { name: `Site ${n}`, domain: `site${n}.test` });

describe("sites", () => {
  test("the trial has Growth's limits", async () => {
    expect((await owner().call("getBilling", {})).limits).toEqual({ sites: { used: 0, max: 20 }, members: { used: 1, max: 10 }, links: { used: 0, max: null } });
    expect(PLANS.trial).toMatchObject({ monthlyEvents: PLANS.growth.monthlyEvents, maxSites: PLANS.growth.maxSites, maxMembers: PLANS.growth.maxMembers });
  });

  test("Starter takes five sites; a sixth is refused until one is deleted", async () => {
    await onPlan("starter");
    const created = [];
    for (let n = 1; n <= 5; n++) created.push(await addSite(n));
    await expect(addSite(6)).rejects.toMatchObject({ code: "forbidden", message: expect.stringContaining("allows 5 sites") });
    expect((await owner().call("getBilling", {})).limits.sites).toEqual({ used: 5, max: 5 });
    await owner().call("deleteSite", { siteId: created[0]!.id });
    await addSite(6);
  });

  test("Growth takes twenty; Scale has no limit", async () => {
    await onPlan("growth");
    expect((await owner().call("getBilling", {})).limits.sites).toEqual({ used: 5, max: 20 });
    await onPlan("scale");
    expect((await owner().call("getBilling", {})).limits.sites).toEqual({ used: 5, max: null });
    await addSite(7);
  });
});

describe("members", () => {
  test("on Starter a pending invitation takes the second seat, and its invitee can still join", async () => {
    await onPlan("starter");
    await owner().call("inviteMember", { email: "ken@shop.test", role: "viewer" });
    const token = inviteToken();
    expect((await owner().call("getBilling", {})).limits.members).toEqual({ used: 2, max: 2 });
    await expect(owner().call("inviteMember", { email: "amy@shop.test", role: "viewer" })).rejects.toMatchObject({
      code: "forbidden",
      message: expect.stringContaining("allows 2 members"),
    });
    await app.as("ken").call("acceptInvitation", { token });
    expect((await owner().call("getBilling", {})).limits.members).toEqual({ used: 2, max: 2 });
  });

  test("after a downgrade, an invitation sent while there was room cannot take a seat that is gone", async () => {
    await onPlan("growth");
    await owner().call("inviteMember", { email: "amy@shop.test", role: "viewer" });
    const token = inviteToken();
    await onPlan("starter");
    await expect(app.as("amy").call("acceptInvitation", { token })).rejects.toMatchObject({ code: "forbidden" });
    await onPlan("growth");
    await app.as("amy").call("acceptInvitation", { token });
    expect(await owner().call("listMembers", {})).toHaveLength(3);
  });
});

describe("the Free plan", () => {
  let soloOrg: string;
  let siteId: string;
  const solo = () => app.as("solo", soloOrg);

  test("takes two sites and its one owner, and no invitation", async () => {
    soloOrg = (await app.as("solo").call("createOrg", { name: "Blog" })).id;
    await app.db.update(billingAccounts).set({ status: "free", planId: "free", trialEndsAt: null }).where(eq(billingAccounts.scope, `org:${soloOrg}`));
    siteId = (await solo().call("createSite", { name: "Blog", domain: "blog.test" })).id;
    await solo().call("createSite", { name: "Shop", domain: "shop.blog.test" });
    await expect(solo().call("createSite", { name: "Third", domain: "third.blog.test" })).rejects.toMatchObject({ code: "forbidden", message: expect.stringContaining("The Free plan allows 2 sites") });
    await expect(solo().call("inviteMember", { email: "ken@shop.test", role: "viewer" })).rejects.toMatchObject({ code: "forbidden", message: expect.stringContaining("allows 1 member,") });
    expect((await solo().call("getBilling", {})).limits).toEqual({ sites: { used: 2, max: 2 }, members: { used: 1, max: 1 }, links: { used: 0, max: 500 } });
  });

  test("takes 500 short links, archived ones included; UTM URLs saved without one do not count", async () => {
    const scope = `org:${soloOrg}`;
    await app.db.insert(links).values(
      Array.from({ length: 499 }, (_, n) => ({ id: `lnk_seeded${String(n).padStart(4, "0")}`, scope, siteId, code: `seed${n}`, name: `Seed ${n}`, destination: "/", createdBy: "solo", archivedAt: n % 2 ? new Date() : null })),
    );
    await solo().call("saveUtmLink", { siteId, destination: "/", utm: { source: "newsletter", medium: "email", campaign: "weekly" } });
    await solo().call("createLink", { siteId, name: "Last", destination: "/" });
    expect((await solo().call("getBilling", {})).limits.links).toEqual({ used: 500, max: 500 });
    await expect(solo().call("createLink", { siteId, name: "One more", destination: "/" })).rejects.toMatchObject({ code: "forbidden", message: expect.stringContaining("allows 500 short links") });
    await app.db.update(billingAccounts).set({ status: "active", planId: "starter" }).where(eq(billingAccounts.scope, scope));
    await solo().call("createLink", { siteId, name: "One more", destination: "/" });
  });

  const onPlan = (planId: "free" | "starter") => app.db.update(billingAccounts).set({ planId }).where(eq(billingAccounts.scope, `org:${soloOrg}`));
  const goal = (n: number) => solo().call("createGoal", { siteId, name: `Goal ${n}`, match: { kind: "event", event: `goal_${n}` } });
  const funnel = () => ({ kind: "funnel" as const, steps: [{ match: { kind: "pageview" as const, path: "/pricing" } }, { match: { kind: "event" as const, event: "purchase" } }] });

  test("takes three goals a site: archiving one makes room, and an archived goal is kept but not computed until restored", async () => {
    await onPlan("free");
    const made = [await goal(1), await goal(2), await goal(3)];
    await expect(goal(4)).rejects.toMatchObject({ code: "forbidden", message: expect.stringContaining("The Free plan allows 3 goals per site") });
    expect(await solo().call("archiveGoal", { siteId, goalId: made[0]!.id })).toMatchObject({ id: made[0]!.id, archivedAt: expect.any(String) });
    expect((await solo().call("listGoals", { siteId })).map((listed) => listed.name)).toEqual(["Goal 2", "Goal 3"]);
    expect((await solo().call("listGoals", { siteId, archived: true })).map((listed) => listed.name)).toEqual(["Goal 1"]);
    const trend = await solo().call("query", { siteId, range: { last: "30d" }, report: { kind: "trend", interval: "day", metrics: ["visitors", { goal: made[0]!.id, measure: "conversions" }] } });
    expect(trend.issues).toEqual([{ kind: "goal_archived", goalId: made[0]!.id, goalName: "Goal 1" }]);
    await goal(4);
    await expect(solo().call("restoreGoal", { siteId, goalId: made[0]!.id })).rejects.toMatchObject({ code: "forbidden", message: expect.stringContaining("allows 3 goals per site") });
  });

  test("a site left with more goals than the plan allows is settled like sites and members: the owner chooses, the rest are archived", async () => {
    await onPlan("starter");
    const [archived] = await solo().call("listGoals", { siteId, archived: true });
    await solo().call("restoreGoal", { siteId, goalId: archived!.id });
    const live = await solo().call("listGoals", { siteId });
    await solo().call("pinGoals", { siteId, goalIds: [live[3]!.id] });
    await onPlan("free");
    expect(await solo().call("getBilling", {})).toMatchObject({ fit: { over: true } });
    await expect(solo().call("listGoals", { siteId })).rejects.toMatchObject({ code: "forbidden", message: expect.stringContaining("a site with more goals") });
    const fit = await solo().call("getPlanFit", {});
    expect(fit.plan).toMatchObject({ maxGoals: 3 });
    expect(fit.goals.map((listed) => [listed.name, listed.pinned])).toEqual([["Goal 4", true], ["Goal 1", false], ["Goal 2", false], ["Goal 3", false]]);
    expect(fit.suggested.goalIds).toEqual(fit.goals.slice(0, 3).map((listed) => listed.id));
    const keep = { siteIds: [...fit.suggested.siteIds], userIds: ["solo"], invitationIds: [] };
    await expect(solo().call("applyPlanFit", { ...keep, goalIds: fit.goals.map((listed) => listed.id) })).rejects.toMatchObject({ code: "invalid_input", message: expect.stringContaining("3 goals per site") });
    await expect(solo().call("applyPlanFit", { ...keep, goalIds: ["goal_notours000000"] })).rejects.toMatchObject({ code: "invalid_input" });
    expect(await solo().call("applyPlanFit", { ...keep, goalIds: fit.goals.slice(1).map((listed) => listed.id) })).toMatchObject({ archived: 0, removed: 0, archivedGoals: 1 });
    expect(await solo().call("getBilling", {})).toMatchObject({ fit: { over: false } });
    expect((await solo().call("listGoals", { siteId })).map((listed) => listed.name)).toEqual(["Goal 1", "Goal 2", "Goal 3"]);
    expect((await solo().call("listGoals", { siteId, archived: true })).map((listed) => listed.name)).toEqual(["Goal 4"]);
    expect((await solo().call("getSite", { siteId })).pinnedGoals).toEqual([]);
  });

  test("has no funnels: one cannot be saved or run, and a funnel saved on a larger plan is kept but not run", async () => {
    await onPlan("starter");
    const saved = await solo().call("saveReport", { siteId, name: "Checkout", definition: { range: { last: "30d" }, report: funnel() } });
    expect(await solo().call("query", { siteId, range: { last: "30d" }, report: funnel() })).toMatchObject({ kind: "funnel" });
    await onPlan("free");
    const refused = { code: "forbidden", message: expect.stringContaining("The Free plan has no funnels") };
    await expect(solo().call("query", { siteId, range: { last: "30d" }, report: funnel() })).rejects.toMatchObject(refused);
    await expect(solo().call("runReport", { siteId, reportId: saved.id })).rejects.toMatchObject(refused);
    await expect(solo().call("saveReport", { siteId, name: "Sign-up", definition: { range: { last: "30d" }, report: funnel() } })).rejects.toMatchObject(refused);
    expect((await solo().call("listReports", { siteId })).map((report) => report.name)).toEqual(["Checkout"]);
    expect(await solo().call("query", { siteId, range: { last: "30d" }, report: { kind: "trend", interval: "day", metrics: ["visitors"] } })).toMatchObject({ kind: "trend" });
  });

  test("shows the last 183 days: a longer range starts there, and a paid plan reaches all of it", async () => {
    const trend = () => ({ kind: "trend" as const, interval: "month" as const, metrics: ["visitors" as const] });
    const days = (range: { readonly from: string; readonly to: string }) => Math.round((Date.parse(range.to) - Date.parse(range.from)) / 86_400_000) + 1;
    expect(days((await solo().call("query", { siteId, range: { last: "12mo" }, report: trend() })).meta.range)).toBe(183);
    expect(days((await solo().call("query", { siteId, range: { last: "90d" }, report: trend() })).meta.range)).toBe(90);
    await onPlan("starter");
    expect(days((await solo().call("query", { siteId, range: { last: "12mo" }, report: trend() })).meta.range)).toBeGreaterThanOrEqual(365);
  });
});
