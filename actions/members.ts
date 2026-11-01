import { z } from "zod";

import { invitations, memberships } from "../schema/index.js";
import { type InvitationId, type OrgId, type Role, ROLES } from "../tenancy/index.js";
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

export const memberActions = {
  listMembers: orgAction({
    description: "List the members of the current organization and their roles.",
    role: "viewer",
    input: z.object({}),
    reads: [memberships],
    run: async (_input, ctx): Promise<readonly MemberSummary[]> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  listInvitations: orgAction({
    description: "List pending invitations to the current organization.",
    role: "admin",
    input: z.object({}),
    reads: [invitations],
    run: async (_input, ctx): Promise<readonly InvitationSummary[]> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  inviteMember: orgAction({
    description:
      "Invite someone by email with a role. Only an owner can invite an owner. The link expires in 7 days.",
    role: "admin",
    input: z.object({ email: z.email(), role }),
    writes: [invitations],
    run: async (_input, ctx): Promise<InvitationSummary> => {
      // TODO: owner role needs ctx.access.role === "owner"; store SHA-256 of a random token;
      // platform().mailer sends `${origin}/invite/<token>`.
      void ctx;
      throw new Error("not implemented");
    },
  }),

  revokeInvitation: orgAction({
    description: "Revoke a pending invitation.",
    role: "admin",
    input: z.object({ invitationId: z.string() }),
    writes: [invitations],
    run: async (_input, ctx): Promise<{ readonly revoked: InvitationId }> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  acceptInvitation: userAction({
    description: "Join an organization with the token from an invitation email.",
    input: z.object({ token: z.string().min(20) }),
    writes: [memberships, invitations],
    run: async (_input, ctx): Promise<{ readonly orgId: OrgId; readonly role: Role }> => {
      // TODO: member callers only; token hash match, not expired, not accepted; the signed-in
      // user's verified email must equal the invitation's.
      void ctx;
      throw new Error("not implemented");
    },
  }),

  changeMemberRole: orgAction({
    description:
      "Change a member's role. Only an owner can grant or remove the owner role; the last owner cannot be demoted.",
    role: "admin",
    input: z.object({ userId: z.string(), role }),
    writes: [memberships],
    run: async (_input, ctx): Promise<MemberSummary> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  removeMember: orgAction({
    description: "Remove a member from the current organization. The last owner cannot be removed.",
    role: "admin",
    input: z.object({ userId: z.string() }),
    writes: [memberships],
    confirm: true,
    run: async (_input, ctx): Promise<{ readonly removed: string }> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  leaveOrg: orgAction({
    description: "Leave the current organization. The last owner cannot leave.",
    role: "viewer",
    input: z.object({}),
    writes: [memberships],
    run: async (_input, ctx): Promise<{ readonly left: OrgId }> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),
};
