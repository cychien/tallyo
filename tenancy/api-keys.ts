import type { Database } from "@parlor/data";

import type { ApiKeyId, OrgId } from "./ids.js";
import type { KeyCaller } from "./principal.js";
import type { KeyRole } from "./roles.js";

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
  void tx;
  void input;
  throw new Error("not implemented");
}

/**
 * The key's caller, or undefined when no live key has this secret. Touches `last_used_at` at most
 * once a minute per key (a fire-and-forget update), so verification stays one read.
 */
export async function verifyApiKey(db: Database, presented: string): Promise<KeyCaller | undefined> {
  void db;
  void presented;
  throw new Error("not implemented");
}
