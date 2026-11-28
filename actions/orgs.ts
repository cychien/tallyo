import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { avatarSchema, avatarUrl, setOrgAvatar } from "../avatars/index.js";
import { currencyOf, endSubscriptions, openTrial } from "../billing/index.js";
import { retireOrg } from "../edge/index.js";
import { type Platform, platform } from "../platform/index.js";
import { apiKeys, billingAccounts, invitations, memberships, orgAvatars, orgs, reportSnapshots, sites } from "../schema/index.js";
import { callerOf, formatScope, newId, type OrgId, type OrgScope, parseScope, type Role, siteIdSchema } from "../tenancy/index.js";
import { orgAction, userAction } from "./define.js";

export interface OrgSummary {
  readonly id: OrgId;
  readonly name: string;
  /** The image's URL, a path on the app's origin that changes with the image; null for the default mark. */
  readonly avatar: string | null;
  readonly role: Role;
}

const orgName = z.string().trim().min(1).max(80);

async function orgSummary(db: Database, org: OrgScope, role: Role): Promise<OrgSummary> {
  const [row] = await db
    .select({ name: orgs.name, avatarHash: orgAvatars.hash })
    .from(orgs)
    .leftJoin(orgAvatars, eq(orgAvatars.scope, orgs.scope))
    .where(eq(orgs.scope, formatScope(org)))
    .limit(1);
  if (!row) throw new ActionError("not_found", "No such organization.");
  return { id: org.orgId, name: row.name, avatar: avatarUrl("org", org.orgId, row.avatarHash), role };
}

export const orgActions = {
  listMyOrgs: userAction({
    description:
      "List the organizations you belong to, with your role in each. Send an org's id as the " +
      "x-tallyo-org header (or ?org= on the MCP URL) to act in it.",
    input: z.object({}),
    reads: [memberships, orgs, orgAvatars],
    run: async (_input, ctx): Promise<readonly OrgSummary[]> => {
      const caller = callerOf(ctx.principal);
      if (caller.kind === "anonymous") throw new ActionError("unauthenticated", "Sign in first.");
      if (caller.kind === "key") return [await orgSummary(ctx.db, { kind: "org", orgId: caller.orgId }, caller.role)];
      const rows = await ctx.db
        .select({ id: orgs.id, name: orgs.name, avatarHash: orgAvatars.hash, role: memberships.role })
        .from(memberships)
        .innerJoin(orgs, eq(orgs.scope, memberships.scope))
        .leftJoin(orgAvatars, eq(orgAvatars.scope, memberships.scope))
        .where(eq(memberships.userId, caller.userId))
        .orderBy(orgs.name);
      return rows.map((row) => ({ id: row.id as OrgId, name: row.name, avatar: avatarUrl("org", row.id, row.avatarHash), role: row.role }));
    },
  }),

  siteOrg: userAction({
    description:
      "Which of your organizations a site belongs to, so a link to a site in another of your organizations can switch to it. " +
      "not_found when the site is deleted or in no organization you belong to.",
    input: z.object({ siteId: siteIdSchema }),
    reads: [memberships, sites],
    run: async ({ siteId }, ctx): Promise<{ readonly orgId: OrgId }> => {
      const caller = callerOf(ctx.principal);
      if (caller.kind === "anonymous") throw new ActionError("unauthenticated", "Sign in first.");
      const site = and(eq(sites.id, siteId), isNull(sites.deletedAt), isNull(sites.archivedAt));
      const [row] =
        caller.kind === "key"
          ? await ctx.db.select({ scope: sites.scope }).from(sites).where(and(site, eq(sites.scope, formatScope({ kind: "org", orgId: caller.orgId })))).limit(1)
          : await ctx.db
              .select({ scope: sites.scope })
              .from(sites)
              .innerJoin(memberships, eq(memberships.scope, sites.scope))
              .where(and(site, eq(memberships.userId, caller.userId)))
              .limit(1);
      const scope = row ? parseScope(row.scope) : null;
      if (scope?.kind !== "org") throw new ActionError("not_found", "No such site in your organizations.");
      return { orgId: scope.orgId };
    },
  }),

  createOrg: userAction({
    description: "Create an organization. You become its owner, and it starts a 14-day trial of the Growth plan, then moves to the Free plan unless an owner subscribes.",
    input: z.object({ name: orgName }),
    writes: [orgs, memberships, billingAccounts],
    run: async ({ name }, ctx): Promise<OrgSummary> => {
      const caller = callerOf(ctx.principal);
      if (caller.kind !== "member") throw new ActionError("forbidden", "Only a signed-in person can create an organization.");
      const id = newId("org");
      const org: OrgScope = { kind: "org", orgId: id };
      await ctx.db.insert(orgs).values({ id, scope: formatScope(org), name, createdBy: caller.userId });
      await ctx.db.insert(memberships).values({ scope: formatScope(org), userId: caller.userId, role: "owner" });
      await openTrial(ctx.db, org, platform().now(), currencyOf(ctx.request));
      return { id, name, avatar: null, role: "owner" };
    },
  }),

  updateOrg: orgAction({
    description: "Change the current organization's name or avatar.",
    role: "admin",
    input: z.object({ name: orgName.optional(), avatar: avatarSchema.optional() }),
    writes: [orgs, orgAvatars],
    run: async ({ name, avatar }, { db, org, access }): Promise<OrgSummary> => {
      if (name !== undefined) await db.update(orgs).set({ name }).where(eq(orgs.scope, formatScope(org)));
      if (avatar !== undefined) await setOrgAvatar(db, formatScope(org), avatar);
      return orgSummary(db, org, access.role);
    },
  }),

  renameOrg: orgAction({
    description: "Rename the current organization; updateOrg also changes its avatar.",
    role: "admin",
    input: z.object({ name: orgName }),
    writes: [orgs],
    run: async ({ name }, { db, org, access }): Promise<OrgSummary> => {
      await db.update(orgs).set({ name }).where(eq(orgs.scope, formatScope(org)));
      return orgSummary(db, org, access.role);
    },
  }),

  deleteOrg: orgAction({
    description:
      "Delete the current organization: every member loses it, its keys and invitations stop working and its sites stop collecting. " +
      "Its sites and analytics data are kept, unreachable. Its Polar subscriptions are revoked first, so it is never charged again.",
    role: "owner",
    input: z.object({ confirmName: z.string().describe("The organization's name, typed again") }),
    writes: [orgs, memberships, sites],
    confirm: true,
    run: async ({ confirmName }, { db, org }): Promise<{ readonly deleted: OrgId }> => {
      const [row] = await db.select().from(orgs).where(eq(orgs.id, org.orgId)).limit(1);
      if (!row) throw new ActionError("not_found", "No such organization.");
      if (row.name !== confirmName.trim()) {
        throw new ActionError("invalid_input", "confirmName does not match the organization's name.");
      }
      await removeOrg(db, platform(), org.orgId);
      return { deleted: org.orgId };
    },
  }),
};

/**
 * Soft-deletes an org: an owner's `deleteOrg`, and the minute job for an org unpaid past billing's
 * DELETE_AFTER_DAYS. Its Polar subscriptions are revoked first, so it is never charged again. Its
 * memberships, invitations and API keys go, so nobody reaches it; its sites are marked deleted and
 * stop collecting; their rows and analytics data are kept until hard deletion is decided.
 */
export async function removeOrg(db: Database, outside: Platform, orgId: OrgId): Promise<void> {
  const scope = formatScope({ kind: "org", orgId });
  const now = outside.now();
  await endSubscriptions(outside.polar, orgId);
  await retireOrg(db, outside, orgId);
  await db.update(sites).set({ deletedAt: now }).where(and(eq(sites.scope, scope), isNull(sites.deletedAt)));
  await db.delete(reportSnapshots).where(eq(reportSnapshots.scope, scope));
  await db.delete(apiKeys).where(eq(apiKeys.scope, scope));
  await db.delete(invitations).where(eq(invitations.scope, scope));
  await db.delete(memberships).where(eq(memberships.scope, scope));
  await db.update(orgs).set({ deletedAt: now }).where(and(eq(orgs.id, orgId), eq(orgs.scope, scope)));
}

/** The org a scope string names; for actions that already ran `orgAction`'s checks. */
export function orgIdOf(scope: string): OrgId {
  return (parseScope(scope) as OrgScope).orgId;
}
