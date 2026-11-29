import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";

import { avatarUrl, userImage } from "../avatars/index.js";
import { requireRoom } from "../billing/index.js";
import { defineMessages } from "../i18n/index.js";
import { callerLocale } from "../i18n/preferences.js";
import { bold, button, paragraph, renderEmail } from "../platform/email.js";
import { platform } from "../platform/index.js";
import { invitations, memberships, orgAvatars, orgs, siteAvatars, sites, user, userAvatars } from "../schema/index.js";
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
import { orgAction, publicAction, userAction } from "./define.js";
import { publishInBackground } from "./notifications.js";

const inviteMail = defineMessages({
  "zh-TW": {
    subject: "你受邀加入 {org} 的 Tallyo 組織",
    preview: "連結 {days} 天內有效。",
    heading: "你受邀加入 {org}",
    body: "按下面的按鈕加入 {org} 的 Tallyo 組織，查看它的網站與報表。連結 {days} 天內有效。",
    accept: "接受邀請",
  },
  "zh-CN": {
    subject: "你受邀加入 {org} 的 Tallyo 组织",
    preview: "链接 {days} 天内有效。",
    heading: "你受邀加入 {org}",
    body: "点击下方按钮加入 {org} 的 Tallyo 组织，查看它的网站与报表。链接 {days} 天内有效。",
    accept: "接受邀请",
  },
  en: {
    subject: "You're invited to join {org} on Tallyo",
    preview: "The link is valid for {days} days.",
    heading: "You're invited to join {org}",
    body: "Use the button below to join {org} on Tallyo and see its sites and reports. The link is valid for {days} days.",
    accept: "Accept invitation",
  },
});

export interface MemberSummary {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  /** The person's image URL, as in `getProfile`. */
  readonly image: string | null;
  readonly role: Role;
  readonly joinedAt: string;
}

export interface InvitationSummary {
  readonly id: InvitationId;
  readonly email: string;
  readonly role: Role;
  readonly expiresAt: string;
  /** Null when an API key sent it. */
  readonly invitedByName: string | null;
}

/** What an invitation link shows before it is accepted; the token is the only key to it. */
export interface InvitationPreview {
  readonly status: "valid" | "expired" | "used" | "invalid";
  readonly email: string | null;
  readonly role: Role | null;
  readonly expiresAt: string | null;
  readonly org: { readonly name: string; readonly avatar: string | null } | null;
  readonly invitedByName: string | null;
  /** The org's live sites; only while the invitation is valid. */
  readonly sites: readonly { readonly name: string; readonly domain: string; readonly avatar: string | null }[];
  readonly signedInEmail: string | null;
  readonly emailMatches: boolean;
}

const role = z.enum(ROLES);
const INVITATION_DAYS = 7;
const inviter = alias(user, "inviter");
const memberColumns = {
  userId: memberships.userId,
  role: memberships.role,
  joinedAt: memberships.createdAt,
  email: user.email,
  name: user.name,
  providerImage: user.image,
  avatarHash: userAvatars.hash,
};

function memberRows(db: Database) {
  return db
    .select(memberColumns)
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .leftJoin(userAvatars, eq(userAvatars.userId, memberships.userId));
}

function summaryOf({ providerImage, avatarHash, joinedAt, ...member }: Awaited<ReturnType<typeof memberRows>>[number]): MemberSummary {
  return { ...member, image: userImage(member.userId, avatarHash, providerImage), joinedAt: joinedAt.toISOString() };
}

async function owners(db: Database, scope: string): Promise<number> {
  const rows = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.scope, scope), eq(memberships.role, "owner")));
  return rows.length;
}

async function memberOf(db: Database, scope: string, userId: string): Promise<MemberSummary> {
  const [row] = await memberRows(db).where(and(eq(memberships.scope, scope), eq(memberships.userId, userId))).limit(1);
  if (!row) throw new ActionError("not_found", "No such member in this organization.");
  return summaryOf(row);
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

/**
 * One invitation per person: refused when the email is already a member's or has an invitation
 * still pending. Runs after `requireRoom` locked the org's billing row, so two requests at once
 * cannot both invite the same address.
 */
async function requireNewInvitee(db: Database, scope: string, email: string, now: Date): Promise<void> {
  const [pending] = await db
    .select({ id: invitations.id })
    .from(invitations)
    .where(and(eq(invitations.scope, scope), eq(invitations.email, email), isNull(invitations.acceptedAt), gt(invitations.expiresAt, now)))
    .limit(1);
  if (pending) throw new ActionError("invalid_input", `${email} already has a pending invitation; revoke it (revokeInvitation) to send a new one.`);
  const [member] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(memberships.scope, scope), sql`lower(${user.email}) = ${email}`))
    .limit(1);
  if (member) throw new ActionError("invalid_input", `${email} is already a member of this organization.`);
}

export const memberActions = {
  listMembers: orgAction({
    description: "List the members of the current organization and their roles.",
    role: "viewer",
    input: z.object({}),
    reads: [memberships, user, userAvatars],
    run: async (_input, { db, org }): Promise<readonly MemberSummary[]> => {
      const rows = await memberRows(db).where(eq(memberships.scope, formatScope(org))).orderBy(memberships.createdAt);
      return rows.map(summaryOf);
    },
  }),

  listInvitations: orgAction({
    description: "List pending invitations to the current organization.",
    role: "admin",
    input: z.object({}),
    reads: [invitations],
    run: async (_input, { db, org }): Promise<readonly InvitationSummary[]> => {
      const rows = await db
        .select({ id: invitations.id, email: invitations.email, role: invitations.role, expiresAt: invitations.expiresAt, invitedByName: inviter.name })
        .from(invitations)
        .leftJoin(inviter, eq(inviter.id, invitations.invitedBy))
        .where(and(eq(invitations.scope, formatScope(org)), isNull(invitations.acceptedAt), gt(invitations.expiresAt, platform().now())))
        .orderBy(invitations.createdAt);
      return rows.map((row) => ({ ...row, id: row.id as InvitationId, expiresAt: row.expiresAt.toISOString() }));
    },
  }),

  inviteMember: orgAction({
    description:
      "Invite someone by email with a role. Only an owner can invite an owner. The link expires in 7 days. " +
      "A pending invitation takes a seat; refused at the plan's member limit (getBilling `limits.members`). " +
      "Refused for an email that is already a member or already has a pending invitation (revokeInvitation, then invite again).",
    role: "admin",
    input: z.object({ email: z.email(), role }),
    writes: [invitations],
    run: async ({ email, role: invited }, { db, org, access, request }): Promise<InvitationSummary> => {
      if (invited === "owner" && access.role !== "owner") throw new ActionError("forbidden", "Only an owner can invite an owner.");
      const scope = formatScope(org);
      const normalized = email.trim().toLowerCase();
      await requireRoom(db, scope, "invitation", platform().now());
      await requireNewInvitee(db, scope, normalized, platform().now());
      const [sender] = access.caller.kind === "member" ? await db.select({ name: user.name }).from(user).where(eq(user.id, access.caller.userId)).limit(1) : [];
      const token = randomBase62(40);
      const id = newId("invitation");
      const expiresAt = new Date(platform().now().getTime() + INVITATION_DAYS * 86_400_000);
      await db.insert(invitations).values({
        id,
        scope,
        email: normalized,
        role: invited,
        tokenHash: await sha256Hex(token),
        invitedBy: access.caller.kind === "member" ? access.caller.userId : `key:${access.caller.keyId}`,
        expiresAt,
      });
      const [named] = await db.select({ name: orgs.name }).from(orgs).where(eq(orgs.id, org.orgId)).limit(1);
      const orgName = named?.name ?? "Tallyo";
      const locale = await callerLocale(db, request, access.caller.kind === "member" ? access.caller.userId : null);
      const t = inviteMail.in(locale);
      await platform().mailer.send({
        to: [normalized],
        ...renderEmail(
          {
            locale,
            subject: t("subject", { org: orgName }),
            preview: t("preview", { days: INVITATION_DAYS }),
            heading: t("heading", { org: orgName }),
            blocks: [paragraph(...t.parts("body", { org: bold(orgName), days: INVITATION_DAYS })), button(t("accept"), `${platform().origin}/invite/${token}`)],
          },
          platform().origin,
        ),
      });
      return { id: id as InvitationId, email: normalized, role: invited, expiresAt: expiresAt.toISOString(), invitedByName: sender?.name ?? null };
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

  getInvitation: publicAction({
    description:
      "What an invitation link offers before you accept it, signed in or not: its status, the organization and its sites, " +
      "who sent it, and whether you are signed in with the invited address. The token is the only key; an unknown one reveals nothing.",
    input: z.object({ token: z.string().min(1).max(200) }),
    reads: [invitations, orgs, orgAvatars, sites, siteAvatars],
    run: async ({ token }, ctx): Promise<InvitationPreview> => {
      const caller = callerOf(ctx.principal);
      const [me] = caller.kind === "member" ? await ctx.db.select({ email: user.email }).from(user).where(eq(user.id, caller.userId)).limit(1) : [];
      const signedInEmail = me?.email ?? null;
      const [found] = await ctx.db
        .select({ invitation: invitations, orgId: orgs.id, orgName: orgs.name, orgAvatarHash: orgAvatars.hash, invitedByName: inviter.name })
        .from(invitations)
        .innerJoin(orgs, eq(orgs.scope, invitations.scope))
        .leftJoin(orgAvatars, eq(orgAvatars.scope, invitations.scope))
        .leftJoin(inviter, eq(inviter.id, invitations.invitedBy))
        .where(eq(invitations.tokenHash, await sha256Hex(token)))
        .limit(1);
      if (!found) {
        return { status: "invalid", email: null, role: null, expiresAt: null, org: null, invitedByName: null, sites: [], signedInEmail, emailMatches: false };
      }
      const { invitation } = found;
      const status = invitation.acceptedAt ? "used" : invitation.expiresAt <= platform().now() ? "expired" : "valid";
      const orgSites =
        status === "valid"
          ? await ctx.db
              .select({ id: sites.id, name: sites.name, domain: sites.domain, avatarHash: siteAvatars.hash })
              .from(sites)
              .leftJoin(siteAvatars, eq(siteAvatars.siteId, sites.id))
              .where(and(eq(sites.scope, invitation.scope), isNull(sites.deletedAt), isNull(sites.archivedAt)))
              .orderBy(sites.createdAt)
          : [];
      return {
        status,
        email: invitation.email,
        role: invitation.role,
        expiresAt: invitation.expiresAt.toISOString(),
        org: { name: found.orgName, avatar: avatarUrl("org", found.orgId, found.orgAvatarHash) },
        invitedByName: found.invitedByName,
        sites: orgSites.map((site) => ({ name: site.name, domain: site.domain, avatar: avatarUrl("site", site.id, site.avatarHash) })),
        signedInEmail,
        emailMatches: signedInEmail?.toLowerCase() === invitation.email,
      };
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
      const [me] = await ctx.db.select({ email: user.email, name: user.name }).from(user).where(eq(user.id, caller.userId)).limit(1);
      if (!me || me.email.toLowerCase() !== invitation.email) {
        throw new ActionError("forbidden", `This invitation is for ${invitation.email}; sign in with that address.`);
      }
      const [already] = await ctx.db
        .select({ role: memberships.role })
        .from(memberships)
        .where(and(eq(memberships.scope, invitation.scope), eq(memberships.userId, caller.userId)))
        .limit(1);
      if (!already) await requireRoom(ctx.db, invitation.scope, "member", platform().now());
      await ctx.db
        .insert(memberships)
        .values({ scope: invitation.scope, userId: caller.userId, role: invitation.role })
        .onConflictDoUpdate({ target: [memberships.scope, memberships.userId], set: { role: invitation.role } });
      await ctx.db.update(invitations).set({ acceptedAt: platform().now() }).where(eq(invitations.id, invitation.id));
      const orgId = (parseScope(invitation.scope) as OrgScope).orgId;
      if (!already) {
        publishInBackground([
          {
            kind: "memberJoined",
            org: orgId,
            siteId: null,
            key: `memberJoined:${invitation.id}`,
            group: orgId,
            at: platform().now(),
            facts: { names: [me.name || me.email], role: invitation.role },
            skip: [caller.userId],
          },
        ]);
      }
      return { orgId, role: invitation.role };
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
