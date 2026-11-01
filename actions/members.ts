import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";

import { platform } from "../platform/index.js";
import { invitations, memberships, orgs, user } from "../schema/index.js";
import {
  callerOf,
  formatScope,
  type InvitationId,
  newId,
  type OrgId,
  type OrgScope,
  parseScope,
  randomBase62,
  type Role,
  ROLES,
  sha256Hex,
} from "../tenancy/index.js";
import { orgAction, userAction } from "./define.js";

export interface MemberSummary {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly role: Role;
  readonly joinedAt: string;
}

export interface InvitationSummary {
  readonly id: InvitationId;
  readonly email: string;
  readonly role: Role;
  readonly expiresAt: string;
}

const role = z.enum(ROLES);
const INVITATION_DAYS = 7;

async function owners(db: Database, scope: string): Promise<number> {
  const rows = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.scope, scope), eq(memberships.role, "owner")));
  return rows.length;
}

async function memberOf(db: Database, scope: string, userId: string): Promise<MemberSummary> {
  const [row] = await db
    .select({ userId: memberships.userId, role: memberships.role, joinedAt: memberships.createdAt, email: user.email, name: user.name })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(memberships.scope, scope), eq(memberships.userId, userId)))
    .limit(1);
  if (!row) throw new ActionError("not_found", "No such member in this organization.");
  return { ...row, joinedAt: row.joinedAt.toISOString() };
}

/** The last owner can be neither demoted nor removed, so an org always has someone who can pay and delete. */
async function keepAnOwner(db: Database, scope: string, userId: string): Promise<void> {
  const [target] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.scope, scope), eq(memberships.userId, userId)))
    .limit(1);
  if (!target) throw new ActionError("not_found", "No such member in this organization.");
  if (target.role === "owner" && (await owners(db, scope)) === 1) {
    throw new ActionError("invalid_input", "An organization needs at least one owner; make someone else owner first.");
  }
}

export const memberActions = {
  listMembers: orgAction({
    description: "List the members of the current organization and their roles.",
    role: "viewer",
    input: z.object({}),
    reads: [memberships],
    run: async (_input, { db, org }): Promise<readonly MemberSummary[]> => {
      const rows = await db
        .select({ userId: memberships.userId, role: memberships.role, joinedAt: memberships.createdAt, email: user.email, name: user.name })
        .from(memberships)
        .innerJoin(user, eq(user.id, memberships.userId))
        .where(eq(memberships.scope, formatScope(org)))
        .orderBy(memberships.createdAt);
      return rows.map((row) => ({ ...row, joinedAt: row.joinedAt.toISOString() }));
    },
  }),

  listInvitations: orgAction({
    description: "List pending invitations to the current organization.",
    role: "admin",
    input: z.object({}),
    reads: [invitations],
    run: async (_input, { db, org }): Promise<readonly InvitationSummary[]> => {
      const rows = await db
        .select()
        .from(invitations)
        .where(and(eq(invitations.scope, formatScope(org)), isNull(invitations.acceptedAt), gt(invitations.expiresAt, platform().now())))
        .orderBy(invitations.createdAt);
      return rows.map((row) => ({ id: row.id as InvitationId, email: row.email, role: row.role, expiresAt: row.expiresAt.toISOString() }));
    },
  }),

  inviteMember: orgAction({
    description:
      "Invite someone by email with a role. Only an owner can invite an owner. The link expires in 7 days.",
    role: "admin",
    input: z.object({ email: z.email(), role }),
    writes: [invitations],
    run: async ({ email, role: invited }, { db, org, access }): Promise<InvitationSummary> => {
      if (invited === "owner" && access.role !== "owner") throw new ActionError("forbidden", "Only an owner can invite an owner.");
      const token = randomBase62(40);
      const id = newId("invitation");
      const expiresAt = new Date(platform().now().getTime() + INVITATION_DAYS * 86_400_000);
      const normalized = email.trim().toLowerCase();
      await db.insert(invitations).values({
        id,
        scope: formatScope(org),
        email: normalized,
        role: invited,
        tokenHash: await sha256Hex(token),
        invitedBy: access.caller.kind === "member" ? access.caller.userId : `key:${access.caller.keyId}`,
        expiresAt,
      });
      const [named] = await db.select({ name: orgs.name }).from(orgs).where(eq(orgs.id, org.orgId)).limit(1);
      await platform().mailer.send({
        to: [normalized],
        subject: `你受邀加入 ${named?.name ?? "Tallyo"} 的 Tallyo 組織`,
        text: `打開這個連結加入（${INVITATION_DAYS} 天內有效）：\n${platform().origin}/invite/${token}\n`,
      });
      return { id: id as InvitationId, email: normalized, role: invited, expiresAt: expiresAt.toISOString() };
    },
  }),

  revokeInvitation: orgAction({
    description: "Revoke a pending invitation.",
    role: "admin",
    input: z.object({ invitationId: z.string() }),
    writes: [invitations],
    run: async ({ invitationId }, { db, org }): Promise<{ readonly revoked: InvitationId }> => {
      const deleted = await db
        .delete(invitations)
        .where(and(eq(invitations.id, invitationId), eq(invitations.scope, formatScope(org)), isNull(invitations.acceptedAt)))
        .returning({ id: invitations.id });
      if (deleted.length === 0) throw new ActionError("not_found", "No such pending invitation.");
      return { revoked: invitationId as InvitationId };
    },
  }),

  acceptInvitation: userAction({
    description: "Join an organization with the token from an invitation email.",
    input: z.object({ token: z.string().min(20) }),
    writes: [memberships, invitations],
    run: async ({ token }, ctx): Promise<{ readonly orgId: OrgId; readonly role: Role }> => {
      const caller = callerOf(ctx.principal);
      if (caller.kind !== "member") throw new ActionError("forbidden", "Only a signed-in person can accept an invitation.");
      const [invitation] = await ctx.db
        .select()
        .from(invitations)
        .where(eq(invitations.tokenHash, await sha256Hex(token)))
        .limit(1);
      if (!invitation || invitation.acceptedAt || invitation.expiresAt <= platform().now()) {
        throw new ActionError("not_found", "This invitation is invalid, used or expired. Ask for a new one.");
      }
      const [me] = await ctx.db.select({ email: user.email }).from(user).where(eq(user.id, caller.userId)).limit(1);
      if (!me || me.email.toLowerCase() !== invitation.email) {
        throw new ActionError("forbidden", `This invitation is for ${invitation.email}; sign in with that address.`);
      }
      await ctx.db
        .insert(memberships)
        .values({ scope: invitation.scope, userId: caller.userId, role: invitation.role })
        .onConflictDoUpdate({ target: [memberships.scope, memberships.userId], set: { role: invitation.role } });
      await ctx.db.update(invitations).set({ acceptedAt: platform().now() }).where(eq(invitations.id, invitation.id));
      return { orgId: (parseScope(invitation.scope) as OrgScope).orgId, role: invitation.role };
    },
  }),

  changeMemberRole: orgAction({
    description:
      "Change a member's role. Only an owner can grant or remove the owner role; the last owner cannot be demoted.",
    role: "admin",
    input: z.object({ userId: z.string(), role }),
    writes: [memberships],
    run: async ({ userId, role: next }, { db, org, access }): Promise<MemberSummary> => {
      const scope = formatScope(org);
      const current = await memberOf(db, scope, userId);
      if ((next === "owner" || current.role === "owner") && access.role !== "owner") {
        throw new ActionError("forbidden", "Only an owner can grant or remove the owner role.");
      }
      if (current.role === "owner" && next !== "owner") await keepAnOwner(db, scope, userId);
      await db.update(memberships).set({ role: next }).where(and(eq(memberships.scope, scope), eq(memberships.userId, userId)));
      return { ...current, role: next };
    },
  }),

  removeMember: orgAction({
    description: "Remove a member from the current organization. The last owner cannot be removed.",
    role: "admin",
    input: z.object({ userId: z.string() }),
    writes: [memberships],
    confirm: true,
    run: async ({ userId }, { db, org, access }): Promise<{ readonly removed: string }> => {
      const scope = formatScope(org);
      const target = await memberOf(db, scope, userId);
      if (target.role === "owner" && access.role !== "owner") throw new ActionError("forbidden", "Only an owner can remove an owner.");
      await keepAnOwner(db, scope, userId);
      await db.delete(memberships).where(and(eq(memberships.scope, scope), eq(memberships.userId, userId)));
      return { removed: userId };
    },
  }),

  leaveOrg: orgAction({
    description: "Leave the current organization. The last owner cannot leave.",
    role: "viewer",
    input: z.object({}),
    writes: [memberships],
    run: async (_input, { db, org, access }): Promise<{ readonly left: OrgId }> => {
      if (access.caller.kind !== "member") throw new ActionError("forbidden", "An API key cannot leave; revoke it instead.");
      const scope = formatScope(org);
      await keepAnOwner(db, scope, access.caller.userId);
      await db.delete(memberships).where(and(eq(memberships.scope, scope), eq(memberships.userId, access.caller.userId)));
      return { left: org.orgId };
    },
  }),
};
