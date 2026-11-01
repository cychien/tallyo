import { z } from "zod";

import { apiKeys } from "../schema/index.js";
import { type ApiKeyId, apiKeyIdSchema, KEY_ROLES, type KeyRole } from "../tenancy/index.js";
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

export const apiKeyActions = {
  listApiKeys: orgAction({
    description: "List the organization's API keys (never their secrets).",
    role: "admin",
    input: z.object({}),
    reads: [apiKeys],
    run: async (_input, ctx): Promise<readonly ApiKeySummary[]> => {
      void ctx;
      throw new Error("not implemented");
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
    run: async (_input, ctx): Promise<ApiKeySummary & { readonly secret: string }> => {
      // TODO: key callers cannot mint keys; role <= ctx.access.role; unattended needs owner;
      // tenancy.issueApiKey(ctx.db, ...).
      void ctx;
      throw new Error("not implemented");
    },
  }),

  revokeApiKey: orgAction({
    description: "Revoke an API key. Calls with it fail from the next request on.",
    role: "admin",
    input: z.object({ keyId: apiKeyIdSchema }),
    writes: [apiKeys],
    confirm: true,
    run: async (_input, ctx): Promise<{ readonly revoked: ApiKeyId }> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),
};
