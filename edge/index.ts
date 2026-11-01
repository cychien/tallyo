import type { Database } from "@parlor/data";

import type { SitePolicyInsertRow } from "../clickhouse/tables.js";
import type { EdgeSiteConfig } from "../ingest/index.js";
import type { Platform } from "../platform/index.js";
import type { OrgId } from "../tenancy/index.js";

/**
 * The data plane's copy of tenant settings, derived, never edited: for each site, the KV config
 * the collect Worker reads and the ClickHouse `site_policies` row the pipeline and the usage
 * query read. Both come from one pure projection of the site row and its org's billing account,
 * so they cannot disagree, and the only writer of either is this module.
 */

/** The inputs, as rows: a site joined to its org's billing account. */
export interface SiteFacts {
  readonly site: {
    readonly id: string;
    readonly scope: string;
    readonly chId: number;
    readonly publicKey: string;
    readonly currency: EdgeSiteConfig["currency"];
    readonly excludedIps: readonly string[];
    readonly excludedHostnames: readonly string[];
    readonly unwantedReferrers: readonly string[];
    readonly ingestSecretHashes: readonly string[];
    readonly deletedAt: Date | null;
  };
  readonly account: {
    readonly collecting: boolean;
    readonly planRetentionDays: number;
    readonly periodStart: Date;
  };
}

export interface Projection {
  readonly kvKey: string;
  readonly config: EdgeSiteConfig;
  /** The writer adds `version` (publish time in ms), so the latest publish wins in ClickHouse. */
  readonly policy: Omit<SitePolicyInsertRow, "version">;
  /** Stable hash of config and policy; equal fingerprints need no write. */
  readonly fingerprint: string;
}

export function project(facts: SiteFacts): Projection {
  // TODO: kvKey = siteConfigKey(publicKey); collecting = account.collecting && deletedAt === null;
  // config carries the site's exclusions, unwantedReferrers and ingest secret hashes;
  // policy = { site_id: chId, org_id: from site.scope, retention_days, period_start };
  // fingerprint = SHA-256 of both.
  void facts;
  throw new Error("not implemented");
}

/**
 * Re-derives and writes the projections of one org's sites now. Called after a commit that
 * changed site settings or the org's billing verdict, so the edge follows within KV's ~60 s.
 */
export async function publishOrg(db: Database, platform: Platform, orgId: OrgId): Promise<void> {
  void db;
  void platform;
  void orgId;
  throw new Error("not implemented");
}

/**
 * The minute sweep: projects every site, writes those whose fingerprint differs from
 * `edge_publications`. Heals a crash between a commit and its publish, and a failed KV write.
 */
export async function publishChanged(
  db: Database,
  platform: Platform,
): Promise<{ readonly written: number }> {
  void db;
  void platform;
  throw new Error("not implemented");
}
