import type { Database } from "@parlor/data";
import { and, eq, isNull } from "drizzle-orm";

import { apiKeys } from "../schema/api-keys.js";
import { type ApiKeyId, newId, type OrgId, randomBase62 } from "./ids.js";
import type { KeyCaller } from "./principal.js";
import type { KeyRole } from "./roles.js";
import { formatScope, type OrgScope, parseScope } from "./scope.js";

/**
 * D21 org API keys: `tly_live_<24 base62 chars>`. Only the SHA-256 of the whole key is stored;
 * verification is one indexed lookup by that hash. Revocation takes effect on the next request:
 * keys hold no streams, so there is nothing to abort.
 */
export const API_KEY_PREFIX = "tly_live_";

export function looksLikeApiKey(bearer: string): boolean {
  return bearer.startsWith(API_KEY_PREFIX);
}

export interface IssuedKey {
  readonly id: ApiKeyId;
  /** Shown once, never stored. */
  readonly secret: string;
  readonly displayPrefix: string;
}

export async function issueApiKey(
  tx: Database,
  input: {
    readonly orgId: OrgId;
    readonly name: string;
    readonly role: KeyRole;
    readonly unattended: boolean;
    readonly createdBy: string;
  },
): Promise<IssuedKey> {
  const id = newId("key");
  const secret = API_KEY_PREFIX + randomBase62(24);
  const displayPrefix = secret.slice(0, API_KEY_PREFIX.length + 4);
  await tx.insert(apiKeys).values({
    id,
    scope: formatScope({ kind: "org", orgId: input.orgId }),
    name: input.name,
    role: input.role,
    displayPrefix,
    secretHash: await sha256Hex(secret),
    unattended: input.unattended,
    createdBy: input.createdBy,
  });
  return { id, secret, displayPrefix };
}

/**
 * The key's caller, or undefined when no live key has this secret. Touches `last_used_at` at most
 * once a minute per key (a fire-and-forget update), so verification stays one read.
 */
export async function verifyApiKey(db: Database, presented: string): Promise<KeyCaller | undefined> {
  if (!/^tly_live_[A-Za-z0-9]{24}$/.test(presented)) return undefined;
  const [row] = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.secretHash, await sha256Hex(presented)), isNull(apiKeys.revokedAt)))
    .limit(1);
  if (!row) return undefined;
  const now = Date.now();
  if (!row.lastUsedAt || now - row.lastUsedAt.getTime() > 60_000) {
    void db
      .update(apiKeys)
      .set({ lastUsedAt: new Date(now) })
      .where(eq(apiKeys.id, row.id))
      .catch(() => undefined);
  }
  return {
    kind: "key",
    keyId: row.id as ApiKeyId,
    orgId: (parseScope(row.scope) as OrgScope).orgId,
    role: row.role,
    name: row.name,
    unattended: row.unattended,
    demo: false,
  };
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
