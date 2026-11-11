import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";

import { billingAccounts, memberships, orgs, sites } from "../schema/index.js";
import { formatScope, type OrgId } from "../tenancy/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { type PolarApi, PolarError } from "./polar.js";

/**
 * Deleting an org revokes every subscription Polar holds for it first, so a deleted org is never
 * charged again. Deletion is soft: nobody reaches the org, its sites and data are kept.
 */
let app: TestApp;
const subscriptions = new Map<string, string[]>();
const revoked: string[] = [];
let refuse = false;

const polar: PolarApi = {
  createCheckout: async () => ({ url: "" }),
  createPortalSession: async () => ({ url: "" }),
  activeSubscriptions: async (orgId) => subscriptions.get(orgId) ?? [],
  revokeSubscription: async (subscriptionId) => {
    if (refuse) throw new PolarError(`/subscriptions/${subscriptionId}`, 500, "unavailable");
    revoked.push(subscriptionId);
  },
};

beforeAll(async () => {
  app = await startApp({ polar });
  await addUsers(app.db, { id: "owner", email: "owner@shop.test" });
}, 60_000);

afterAll(() => app?.close());

async function org(name: string): Promise<OrgId> {
  return (await app.as("owner").call("createOrg", { name })).id;
}

const exists = async (orgId: OrgId) => (await app.db.select().from(orgs).where(and(eq(orgs.id, orgId), isNull(orgs.deletedAt)))).length === 1;

test("a paid org's subscription is revoked before the org is deleted", async () => {
  const orgId = await org("Paid Co");
  subscriptions.set(orgId, ["sub_paid"]);
  await app.db
    .update(billingAccounts)
    .set({ status: "active", planId: "starter", polarSubscriptionId: "sub_paid" })
    .where(eq(billingAccounts.scope, formatScope({ kind: "org", orgId })));
  revoked.length = 0;
  await app.as("owner", orgId).call("deleteOrg", { confirmName: "Paid Co" });
  expect(revoked).toEqual(["sub_paid"]);
  expect(await exists(orgId)).toBe(false);
});

test("a subscription paid for moments ago is revoked though its webhook has not arrived", async () => {
  const orgId = await org("Just Paid Co");
  subscriptions.set(orgId, ["sub_just_paid"]);
  revoked.length = 0;
  await app.as("owner", orgId).call("deleteOrg", { confirmName: "Just Paid Co" });
  expect(revoked).toEqual(["sub_just_paid"]);
  expect(await exists(orgId)).toBe(false);
});

test("an org on its trial is deleted without revoking anything", async () => {
  const orgId = await org("Trial Co");
  revoked.length = 0;
  await app.as("owner", orgId).call("deleteOrg", { confirmName: "Trial Co" });
  expect(revoked).toEqual([]);
  expect(await exists(orgId)).toBe(false);
});

test("when Polar cannot revoke, the org stays, so nothing is left billing a deleted org", async () => {
  const orgId = await org("Stuck Co");
  subscriptions.set(orgId, ["sub_stuck"]);
  refuse = true;
  await expect(app.as("owner", orgId).call("deleteOrg", { confirmName: "Stuck Co" })).rejects.toThrow();
  refuse = false;
  expect(await exists(orgId)).toBe(true);
});

test("deletion is soft: members lose the org, its sites are marked deleted and kept", async () => {
  const orgId = await org("Soft Co");
  const site = await app.as("owner", orgId).call("createSite", { name: "Soft", domain: "soft.test" });
  await app.as("owner", orgId).call("deleteOrg", { confirmName: "Soft Co" });
  expect(await app.as("owner").call("listMyOrgs", {})).not.toContainEqual(expect.objectContaining({ id: orgId }));
  await expect(app.as("owner", orgId).call("listSites", {})).rejects.toMatchObject({ code: "forbidden" });
  const [kept] = await app.db.select().from(sites).where(eq(sites.id, site.id));
  expect(kept?.deletedAt).toBeInstanceOf(Date);
  expect(await app.db.select().from(orgs).where(eq(orgs.id, orgId))).toHaveLength(1);
  expect(await app.db.select().from(memberships).where(eq(memberships.scope, `org:${orgId}`))).toHaveLength(0);
});
