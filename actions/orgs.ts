import { z } from "zod";

import { billingAccounts, memberships, orgs } from "../schema/index.js";
import { type OrgId, type Role } from "../tenancy/index.js";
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
      // TODO: memberships of userOf(ctx.principal) joined to orgs; keys answer their one org.
      void ctx;
      throw new Error("not implemented");
    },
  }),

  createOrg: userAction({
    description: "Create an organization. You become its owner, and it starts a 14-day trial.",
    input: z.object({ name: z.string().trim().min(1).max(80) }),
    writes: [orgs, memberships, billingAccounts],
    run: async (_input, ctx): Promise<OrgSummary> => {
      // TODO: member callers only (keys cannot create orgs); in ctx.db (the transaction): insert org,
      // owner membership, billing.openTrial(ctx.db, scope, now).
      void ctx;
      throw new Error("not implemented");
    },
  }),

  renameOrg: orgAction({
    description: "Rename the current organization.",
    role: "admin",
    input: z.object({ name: z.string().trim().min(1).max(80) }),
    writes: [orgs],
    run: async (_input, ctx): Promise<OrgSummary> => {
      void ctx;
      throw new Error("not implemented");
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
    run: async (_input, ctx): Promise<{ readonly deleted: OrgId }> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),
};
