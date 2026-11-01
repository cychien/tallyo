/**
 * D53 email identity, the one implementation the browser script and the collector share, so the
 * same address always yields the same key. Zero dependencies: Web Crypto exists in browsers
 * (secure contexts only) and in Workers.
 *
 * The key is `em_` + SHA-256 hex of the trimmed, lowercased address. The raw address never leaves
 * the function that hashes it: the script drops the property after hashing, and where Web Crypto
 * is unavailable (a page served over plain http) it drops the property without identifying.
 */
export const EMAIL_KEY_PREFIX = "em_";

/** Trimmed and lowercased, or undefined when it is not one address (no `@`, whitespace inside). */
export function normalizeEmail(raw: string): string | undefined {
  // TODO: const value = raw.trim().toLowerCase(); one "@" with text on both sides and no
  // whitespace -> value; else undefined (dropped, never stored).
  void raw;
  throw new Error("not implemented");
}

/** SHA-256 hex of the normalized address; undefined when it does not normalize or Web Crypto is absent. */
export async function hashEmail(raw: string): Promise<string | undefined> {
  // TODO: const email = normalizeEmail(raw); if (!email || !globalThis.crypto?.subtle) return undefined
  // hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email)))
  void raw;
  throw new Error("not implemented");
}

export function emailKey(hash: string): string {
  return EMAIL_KEY_PREFIX + hash;
}
