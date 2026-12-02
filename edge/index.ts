import type { Database } from "@parlor/data";
import { eq } from "drizzle-orm";

import { PLANS } from "../billing/index.js";
import { DEMO_CH_IDS, DEMO_HISTORY_DAYS } from "../demo/identity.js";
import type { ClickHouseHttp } from "../clickhouse/http.js";
import type { SiteCalendarInsertRow, SitePolicyInsertRow } from "../clickhouse/index.js";
import { CALENDAR_FROM, CALENDAR_TO, type CalendarInterval, calendarIntervals, type EdgeSiteConfig, siteConfigKey } from "../ingest/index.js";
import type { Platform } from "../platform/index.js";
import { billingAccounts, edgePublications, sites } from "../schema/index.js";
import { formatScope, type OrgId } from "../tenancy/index.js";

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
    readonly timezone: string;
    readonly calendarGen: number;
    readonly excludedIps: readonly string[];
    readonly excludedHostnames: readonly string[];
    readonly trackedPaths: readonly string[];
    readonly excludedPaths: readonly string[];
    readonly unwantedReferrers: readonly string[];
    readonly ingestSecretHashes: readonly string[];
    readonly revenueIngestHash?: string | null;
    readonly archivedAt: Date | null;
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
  readonly calendar: { readonly timezone: string; readonly gen: number };
  /** Stable hash of config, policy and calendar; equal fingerprints need no write. */
  readonly fingerprint: string;
}

export function project(facts: SiteFacts): Projection {
  const { site, account } = facts;
  const deleted = site.deletedAt !== null;
  const config: EdgeSiteConfig = {
    v: 1,
    chId: site.chId,
    currency: site.currency,
    // The demo site's events come only from the pipeline's demo job, never from a page.
    collecting: account.collecting && !deleted && site.archivedAt === null && !DEMO_CH_IDS.has(site.chId),
    excludedIps: [...site.excludedIps],
    excludedHostnames: [...site.excludedHostnames],
    trackedPaths: [...site.trackedPaths],
    excludedPaths: [...site.excludedPaths],
    unwantedReferrers: [...site.unwantedReferrers],
    ingestSecretHashes: [...site.ingestSecretHashes, ...(site.revenueIngestHash ? [site.revenueIngestHash] : [])],
  };
  const policy: Omit<SitePolicyInsertRow, "version"> = {
    site_id: site.chId,
    org_id: site.scope.replace(/^org:/, ""),
    retention_days: deleted ? 0 : account.planRetentionDays,
    period_start: account.periodStart.toISOString().slice(0, 19).replace("T", " "),
    timezone: site.timezone,
  };
  const calendar = { timezone: site.timezone, gen: site.calendarGen };
  return { kvKey: siteConfigKey(site.publicKey), config, policy, calendar, fingerprint: fingerprintOf(JSON.stringify([config, policy, calendar])) };
}

/**
 * A site's calendar rows for one generation: its offsets from 2000 to 2100 as RANGE_HASHED
 * intervals, whose bounds are inclusive, so each ends one second before the next begins.
 */
export function calendarRows(chId: number, calendar: Projection["calendar"], publishedAt: Date): readonly SiteCalendarInsertRow[] {
  const at = (instant: Date) => instant.toISOString().slice(0, 19).replace("T", " ");
  return intervalsOf(calendar.timezone).map((interval) => ({
    site_id: chId,
    gen: calendar.gen,
    timezone: calendar.timezone,
    valid_from: at(interval.validFrom),
    valid_to: at(new Date(interval.validTo.getTime() - 1000)),
    offset_s: interval.offsetSeconds,
    published_at: publishedAt.toISOString().replace("T", " ").replace("Z", ""),
  }));
}

const intervalCache = new Map<string, readonly CalendarInterval[]>();

function intervalsOf(timezone: string): readonly CalendarInterval[] {
  let intervals = intervalCache.get(timezone);
  if (!intervals) {
    intervals = calendarIntervals(timezone, CALENDAR_FROM, CALENDAR_TO);
    intervalCache.set(timezone, intervals);
  }
  return intervals;
}

/** A stable 106-bit hash (two cyrb53 lanes) of the projection; not a security boundary. */
function fingerprintOf(text: string): string {
  const lane = (seed: number) => {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  };
  return `${lane(1)}.${lane(2)}`;
}

async function factsOf(db: Database, where?: { readonly scope: string }): Promise<readonly SiteFacts[]> {
  const rows = await db
    .select({ site: sites, account: billingAccounts })
    .from(sites)
    .innerJoin(billingAccounts, eq(billingAccounts.scope, sites.scope))
    .where(where ? eq(sites.scope, where.scope) : undefined);
  return rows.map(({ site, account }) => ({
    site,
    account: {
      collecting: account.collecting,
      planRetentionDays: DEMO_CH_IDS.has(site.chId) ? DEMO_HISTORY_DAYS : PLANS[account.planId].retentionDays,
      periodStart: account.periodStart,
    },
  }));
}

async function write(db: Database, platform: Platform, projections: readonly { readonly facts: SiteFacts; readonly projection: Projection }[]): Promise<void> {
  if (projections.length === 0) return;
  const version = String(platform.now().getTime());
  await Promise.all(projections.map(({ projection }) => platform.edge.put(projection.kvKey, JSON.stringify(projection.config))));
  await platform.control.insert(
    "site_policies",
    projections.map(({ projection }) => ({ ...projection.policy, version })),
  );
  const publishedAt = platform.now();
  await platform.control.insert(
    "site_calendars",
    projections.flatMap(({ facts, projection }) => calendarRows(facts.site.chId, projection.calendar, publishedAt)),
  );
  for (const { facts, projection } of projections) {
    await db
      .insert(edgePublications)
      .values({ siteId: facts.site.id, scope: facts.site.scope, fingerprint: projection.fingerprint, publishedAt, retentionDays: facts.account.planRetentionDays })
      .onConflictDoUpdate({
        target: edgePublications.siteId,
        set: { fingerprint: projection.fingerprint, publishedAt, retentionDays: facts.account.planRetentionDays },
      });
  }
}

/**
 * Re-derives and writes the projections of one org's sites now. Called after a commit that
 * changed site settings or the org's billing verdict, so the edge follows within KV's ~60 s.
 */
export async function publishOrg(db: Database, platform: Platform, orgId: OrgId): Promise<void> {
  const facts = await factsOf(db, { scope: formatScope({ kind: "org", orgId }) });
  await write(db, platform, facts.map((fact) => ({ facts: fact, projection: project(fact) })));
}

/**
 * The minute sweep: projects every site, writes those whose fingerprint differs from
 * `edge_publications`, plus a slice of the oldest publications. Heals a crash between a commit
 * and its publish and a failed KV write at once; a KV write whose transaction rolled back (actions
 * publish inside their transaction, Parlor has no after-commit hook) heals within the refresh age.
 */
export const REFRESH_AFTER_MS = 60 * 60 * 1000;
const REFRESH_PER_SWEEP = 200;

export async function publishChanged(db: Database, platform: Platform): Promise<{ readonly written: number }> {
  const [facts, published] = await Promise.all([
    factsOf(db),
    db.select({ siteId: edgePublications.siteId, fingerprint: edgePublications.fingerprint, publishedAt: edgePublications.publishedAt }).from(edgePublications),
  ]);
  const known = new Map(published.map((row) => [row.siteId, row]));
  const staleBefore = platform.now().getTime() - REFRESH_AFTER_MS;
  const projected = facts.map((fact) => ({ facts: fact, projection: project(fact) }));
  const changed = projected.filter(({ facts: fact, projection }) => known.get(fact.site.id)?.fingerprint !== projection.fingerprint);
  const stale = projected
    .filter(({ facts: fact }) => {
      const row = known.get(fact.site.id);
      return row !== undefined && !changed.some((entry) => entry.facts.site.id === fact.site.id) && row.publishedAt.getTime() < staleBefore;
    })
    .sort((a, b) => known.get(a.facts.site.id)!.publishedAt.getTime() - known.get(b.facts.site.id)!.publishedAt.getTime())
    .slice(0, REFRESH_PER_SWEEP);
  await write(db, platform, [...changed, ...stale]);
  return { written: changed.length + stale.length };
}

/**
 * When an org is deleted: the collector forgets every site at once and their policies mark them
 * deleted, which the retention job leaves alone (deletion is soft).
 */
export async function retireOrg(db: Database, platform: Platform, orgId: OrgId): Promise<void> {
  const facts = await factsOf(db, { scope: formatScope({ kind: "org", orgId }) });
  if (facts.length === 0) return;
  await Promise.all(facts.map((fact) => platform.edge.delete(siteConfigKey(fact.site.publicKey))));
  const version = String(platform.now().getTime());
  await platform.control.insert(
    "site_policies",
    facts.map((fact) => ({ ...project({ ...fact, site: { ...fact.site, deletedAt: platform.now() } }).policy, version })),
  );
}

/**
 * `pnpm dev` pairs a copy of production's Postgres with an empty local ClickHouse: writes the site
 * policy and calendar of every site the local ClickHouse lacks, so their pages query like production's.
 * The edge (KV) is left alone; a site's next publish fills it.
 */
export async function seedControlPlane(db: Database, control: ClickHouseHttp, now: Date): Promise<{ readonly seeded: number }> {
  const [facts, known] = await Promise.all([factsOf(db), control.select<{ site_id: number }>("SELECT DISTINCT site_id FROM site_policies", new Map())]);
  const have = new Set(known.map((row) => Number(row.site_id)));
  const missing = facts.filter((fact) => !have.has(fact.site.chId)).map((fact) => ({ facts: fact, projection: project(fact) }));
  if (missing.length === 0) return { seeded: 0 };
  const version = String(now.getTime());
  await control.insert("site_policies", missing.map(({ projection }) => ({ ...projection.policy, version })));
  await control.insert("site_calendars", missing.flatMap(({ facts: fact, projection }) => calendarRows(fact.site.chId, projection.calendar, now)));
  return { seeded: missing.length };
}

export { parseRollupGate, type RollupGate, syncDataPlane } from "./data-plane.js";
export { syncExclusions } from "./exclusions.js";
