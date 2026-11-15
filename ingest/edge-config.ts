import type { Currency } from "./vocabulary.js";

/**
 * What the collect Worker knows about a site, read from Workers KV at `siteConfigKey(publicKey)`.
 * Written only by the Tallyo app (edge/), derived from Postgres rows; never
 * edited by hand or by a Worker. KV is eventually consistent (~60 s), which D37 accepts for the
 * over-quota stop.
 */
export interface EdgeSiteConfig {
  readonly v: 1;
  readonly chId: number;
  readonly currency: Currency;
  /** False once the org is over its plan, its trial ended, it has no plan, or the site is deleted. */
  readonly collecting: boolean;
  /** D25 owner exclusions. CIDR blocks (v4 and v6) and exact hostnames. */
  readonly excludedIps: readonly string[];
  readonly excludedHostnames: readonly string[];
  /** Page rules (ingest/paths.ts): only these paths' pageviews count when any are listed; absent in configs written before them. */
  readonly trackedPaths?: readonly string[];
  readonly excludedPaths?: readonly string[];
  /** D51: the site's additions to UNWANTED_REFERRERS (host suffixes); usually empty. */
  readonly unwantedReferrers: readonly string[];
  /** SHA-256 hex of the site's server ingest secrets; two during a rotation. */
  readonly ingestSecretHashes: readonly string[];
}

export function siteConfigKey(publicKey: string): string {
  return `site:${publicKey}`;
}

/** A site's server key is `sk_<public key>_<secret>`, so the collector finds the config by it. */
export function parseIngestKey(
  bearer: string,
): { readonly publicKey: string; readonly secret: string } | undefined {
  const match = /^sk_(pk_[A-Za-z0-9]+)_([A-Za-z0-9]{32,})$/.exec(bearer);
  return match ? { publicKey: match[1]!, secret: match[2]! } : undefined;
}
