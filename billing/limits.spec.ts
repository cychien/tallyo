import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { billingAccounts } from "../schema/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { PLANS } from "./plans.js";

/** Each plan caps the org's live sites and its members (pending invitations included); Scale has no cap. The trial has Growth's. */
let app: TestApp;
let orgId: string;

beforeAll(async () => {
  app = await startApp();
  await addUsers(app.db, { id: "owner", email: "owner@shop.test" }, { id: "ken", email: "ken@shop.test" }, { id: "amy", email: "amy@shop.test" });
  orgId = (await app.as("owner").call("createOrg", { name: "Shop" })).id;
}, 60_000);

afterAll(() => app?.close());

const owner = () => app.as("owner", orgId);
const onPlan = (planId: "starter" | "growth" | "scale") => app.db.update(billingAccounts).set({ planId }).where(eq(billingAccounts.scope, `org:${orgId}`));
const inviteToken = () => /\/invite\/(\w+)/.exec(app.mail.at(-1)!.text)![1]!;
const addSite = (n: number) => owner().call("createSite", { name: `Site ${n}`, domain: `site${n}.test` });

describe("sites", () => {
  test("the trial has Growth's limits", async () => {
    expect((await owner().call("getBilling", {})).limits).toEqual({ sites: { used: 0, max: 20 }, members: { used: 1, max: 10 } });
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
