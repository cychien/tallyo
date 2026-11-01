import { ActionError } from "@parlor/core";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { openTrial } from "../billing/index.js";
import { retireOrg } from "../edge/index.js";
import { platform } from "../platform/index.js";
import { billingAccounts, memberships, orgs } from "../schema/index.js";
import { callerOf, formatScope, newId, type OrgId, type OrgScope, parseScope, type Role } from "../tenancy/index.js";
import { orgAction, userAction } from "./define.js";

export interface OrgSummary {
  readonly id: OrgId;
  readonly name: string;
  readonly role: Role;
}

export const orgActions = {
  listMyOrgs: userAction({
    description:
      "List the organizations you belong to, with your role in each. Send an org's id as the " +
      "x-tallyo-org header (or ?org= on the MCP URL) to act in it.",
    input: z.object({}),
    reads: [memberships, orgs],
    run: async (_input, ctx): Promise<readonly OrgSummary[]> => {
      const caller = callerOf(ctx.principal);
      if (caller.kind === "anonymous") throw new ActionError("unauthenticated", "Sign in first.");
      if (caller.kind === "key") {
        const [org] = await ctx.db.select().from(orgs).where(eq(orgs.id, caller.orgId)).limit(1);
        return org ? [{ id: org.id as OrgId, name: org.name, role: caller.role }] : [];
      }
      const rows = await ctx.db
        .select({ id: orgs.id, name: orgs.name, role: memberships.role })
        .from(memberships)
        .innerJoin(orgs, eq(orgs.scope, memberships.scope))
        .where(eq(memberships.userId, caller.userId))
        .orderBy(orgs.name);
      return rows.map((row) => ({ id: row.id as OrgId, name: row.name, role: row.role }));
    },
  }),

  createOrg: userAction({
    description: "Create an organization. You become its owner, and it starts a 14-day trial.",
    input: z.object({ name: z.string().trim().min(1).max(80) }),
    writes: [orgs, memberships, billingAccounts],
    run: async ({ name }, ctx): Promise<OrgSummary> => {
      const caller = callerOf(ctx.principal);
      if (caller.kind !== "member") throw new ActionError("forbidden", "Only a signed-in person can create an organization.");
      const id = newId("org");
      const org: OrgScope = { kind: "org", orgId: id };
      await ctx.db.insert(orgs).values({ id, scope: formatScope(org), name, createdBy: caller.userId });
      await ctx.db.insert(memberships).values({ scope: formatScope(org), userId: caller.userId, role: "owner" });
      await openTrial(ctx.db, org, platform().now());
      return { id, name, role: "owner" };
    },
  }),

  renameOrg: orgAction({
    description: "Rename the current organization.",
    role: "admin",
    input: z.object({ name: z.string().trim().min(1).max(80) }),
    writes: [orgs],
    run: async ({ name }, { db, org, access }): Promise<OrgSummary> => {
      await db.update(orgs).set({ name }).where(eq(orgs.id, org.orgId));
      return { id: org.orgId, name, role: access.role };
    },
  }),

  deleteOrg: orgAction({
    description:
      "Delete the current organization, its sites, goals, reports and keys. Its analytics data " +
      "is dropped by the retention job. Cancel the subscription in the billing portal first.",
    role: "owner",
    input: z.object({ confirmName: z.string().describe("The organization's name, typed again") }),
    writes: [orgs, memberships],
    confirm: true,
    run: async ({ confirmName }, { db, org }): Promise<{ readonly deleted: OrgId }> => {
      const [row] = await db.select().from(orgs).where(eq(orgs.id, org.orgId)).limit(1);
      if (!row) throw new ActionError("not_found", "No such organization.");
      if (row.name !== confirmName.trim()) {
        throw new ActionError("invalid_input", "confirmName does not match the organization's name.");
      }
      const [account] = await db.select().from(billingAccounts).where(eq(billingAccounts.scope, row.scope)).limit(1);
      if (account && (account.status === "active" || account.status === "past_due") && !account.cancelAtPeriodEnd) {
        throw new ActionError("invalid_input", "Cancel the subscription in the billing portal before deleting the organization.");
      }
      await retireOrg(db, platform(), org.orgId);
      await db.delete(orgs).where(and(eq(orgs.id, org.orgId), eq(orgs.scope, formatScope(org))));
      return { deleted: org.orgId };
    },
  }),
};

/** The org a scope string names; for actions that already ran `orgAction`'s checks. */
export function orgIdOf(scope: string): OrgId {
  return (parseScope(scope) as OrgScope).orgId;
}
