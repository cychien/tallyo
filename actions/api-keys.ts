import { ActionError } from "@parlor/core";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { platform } from "../platform/index.js";
import { apiKeys } from "../schema/index.js";
import { type ApiKeyId, apiKeyIdSchema, atLeast, formatScope, issueApiKey, KEY_ROLES, type KeyRole } from "../tenancy/index.js";
import { orgAction } from "./define.js";

export interface ApiKeySummary {
  readonly id: ApiKeyId;
  readonly name: string;
  readonly role: KeyRole;
  readonly displayPrefix: string;
  readonly unattended: boolean;
  readonly createdAt: string;
  readonly lastUsedAt: string | null;
}

type KeyRow = typeof apiKeys.$inferSelect;

function summaryOf(row: KeyRow): ApiKeySummary {
  return {
    id: row.id as ApiKeyId,
    name: row.name,
    role: row.role,
    displayPrefix: row.displayPrefix,
    unattended: row.unattended,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}

export const apiKeyActions = {
  listApiKeys: orgAction({
    description: "List the organization's API keys (never their secrets).",
    role: "admin",
    input: z.object({}),
    reads: [apiKeys],
    run: async (_input, { db, org }): Promise<readonly ApiKeySummary[]> => {
      const rows = await db
        .select()
        .from(apiKeys)
        .where(and(eq(apiKeys.scope, formatScope(org)), isNull(apiKeys.revokedAt)))
        .orderBy(apiKeys.createdAt);
      return rows.map(summaryOf);
    },
  }),

  createApiKey: orgAction({
    description:
      "Create an API key for an outside agent or program, acting in this organization with a role " +
      "no higher than yours. The secret is returned once. `unattended` (owners only) lets the key " +
      "run actions that otherwise wait for a person to approve them.",
    role: "admin",
    input: z.object({
      name: z.string().trim().min(1).max(80),
      role: z.enum(KEY_ROLES),
      unattended: z.boolean().default(false),
    }),
    writes: [apiKeys],
    confirm: true,
    run: async ({ name, role, unattended }, { db, org, access }): Promise<ApiKeySummary & { readonly secret: string }> => {
      if (access.caller.kind !== "member") throw new ActionError("forbidden", "An API key cannot create keys.");
      if (!atLeast(access.role, role)) throw new ActionError("forbidden", `Your role cannot create a ${role} key.`);
      if (unattended && access.role !== "owner") throw new ActionError("forbidden", "Only an owner can create an unattended key.");
      const issued = await issueApiKey(db, { orgId: org.orgId, name, role, unattended, createdBy: access.caller.userId });
      const [row] = await db.select().from(apiKeys).where(eq(apiKeys.id, issued.id)).limit(1);
      return { ...summaryOf(row!), secret: issued.secret };
    },
  }),

  revokeApiKey: orgAction({
    description: "Revoke an API key. Calls with it fail from the next request on.",
    role: "admin",
    input: z.object({ keyId: apiKeyIdSchema }),
    writes: [apiKeys],
    confirm: true,
    run: async ({ keyId }, { db, org }): Promise<{ readonly revoked: ApiKeyId }> => {
      const revoked = await db
        .update(apiKeys)
        .set({ revokedAt: platform().now() })
        .where(and(eq(apiKeys.id, keyId), eq(apiKeys.scope, formatScope(org)), isNull(apiKeys.revokedAt)))
        .returning({ id: apiKeys.id });
      if (revoked.length === 0) throw new ActionError("not_found", `No live key ${keyId} in this organization.`);
      return { revoked: keyId };
    },
  }),
};
