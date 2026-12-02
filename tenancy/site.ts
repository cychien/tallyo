import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, eq, isNull, sql } from "drizzle-orm";

import { type PlanId, PLANS } from "../billing/plans.js";
import { billingAccounts } from "../schema/billing.js";
import { edgePublications } from "../schema/edge.js";
import { sites } from "../schema/sites.js";
import { visitorExclusions } from "../schema/visitor-exclusions.js";
import type { Currency } from "../ingest/index.js";
import type { ChSiteId, GoalId, OrgId, SiteId } from "./ids.js";
import { formatScope, type OrgScope, parseScope } from "./scope.js";

declare const resolved: unique symbol;

/**
 * A site the caller's org owns, proven by `resolveSite`. The analytics engine and the ClickHouse
 * client take nothing else, so a report cannot be compiled for a site that was not checked
 * against the caller's scope. Do not construct one any other way.
 */
export interface SiteHandle {
  readonly id: SiteId;
  readonly orgId: OrgId;
  readonly chId: ChSiteId;
  readonly name: string;
  readonly domain: string;
  /** IANA name; daily buckets and date ranges cut here (D13). */
  readonly timezone: string;
  /** Reporting currency; changing it re-expresses all history at query time (D12). */
  readonly currency: Currency;
  /** The goals the overview pins, in order (D9). */
  readonly pinnedGoals: readonly GoalId[];
  readonly history: SiteHistory;
  /**
   * How many visitors the site excludes: while any are, every read leaves them out (`tenantQuery`,
   * through ClickHouse's copy of the exclusions), and rollup reads subtract their rows.
   */
  readonly excludedVisitors: number;
  readonly rollups: RollupReadiness;
  readonly [resolved]: true;
}

export interface SiteHistory {
  readonly firstEventAt: Date | undefined;
  readonly retentionDays: number;
  /** How far back the org's plan lets reports reach, in days; absent when it shows everything retained. */
  readonly visibleDays?: number | undefined;
}

export type RollupReadiness =
  | { readonly ready: false }
  | { readonly ready: true; readonly gen: number; readonly build: number; readonly timezone: string };

/**
 * Loads the site only if it belongs to `scope`'s org and is not deleted, in one query; an archived
 * one only when `archived` allows it. A site of another org answers `not_found`, never
 * `forbidden`, so ids are not probeable (A12).
 */
export async function resolveSite(
  db: Database,
  scope: OrgScope,
  siteId: SiteId,
  options: { readonly archived?: boolean } = {},
): Promise<SiteHandle> {
  const [found] = await db
    .select({
      site: sites,
      publication: edgePublications,
      planId: billingAccounts.planId,
      exclusions: sql<{ count: number; key: string }>`(SELECT json_build_object('count', count(*), 'key', ${EXCLUSIONS_KEY}) FROM ${visitorExclusions} WHERE ${visitorExclusions.scope} = ${sites.scope} AND ${visitorExclusions.siteId} = ${sites.id})`,
    })
    .from(sites)
    .leftJoin(edgePublications, eq(edgePublications.siteId, sites.id))
    .leftJoin(billingAccounts, eq(billingAccounts.scope, sites.scope))
    .where(and(eq(sites.id, siteId), eq(sites.scope, formatScope(scope)), isNull(sites.deletedAt)))
    .limit(1);
  if (!found) throw new ActionError("not_found", `No site ${siteId} in this organization.`);
  if (found.site.archivedAt !== null && !options.archived) {
    throw new ActionError("not_found", `Site ${siteId} is archived: its reports are hidden until an admin restores it (restoreSite).`);
  }
  return siteHandleOf(found.site, found.publication, found.planId, found.exclusions);
}

/**
 * The site's exclusions as one value: the md5 of `person@version,...` by person, each version the
 * exclusion's start in ms, "" for none. ClickHouse writes the same of what it has applied
 * (`syncDataPlane`), so the two match only once every exclusion and restore has taken effect there.
 */
const EXCLUSIONS_KEY = sql`coalesce(md5(string_agg(${visitorExclusions.personId} || '@' || floor(extract(epoch from ${visitorExclusions.excludedAt}) * 1000)::bigint, ',' ORDER BY ${visitorExclusions.personId}::numeric)), '')`;

/** Internal to tenancy: the handle of a row `resolveSite` just loaded for the caller's org. */
function siteHandleOf(
  row: typeof sites.$inferSelect,
  publication: typeof edgePublications.$inferSelect | null,
  planId: PlanId | null,
  exclusions: { readonly count: number; readonly key: string },
): SiteHandle {
  const ready =
    publication?.rollupGen != null && publication.rollupBuild != null && publication.rollupGen === row.calendarGen && publication.exclusionsApplied === exclusions.key;
  return {
    id: row.id as SiteId,
    orgId: (parseScope(row.scope) as OrgScope).orgId,
    chId: row.chId as ChSiteId,
    name: row.name,
    domain: row.domain,
    timezone: row.timezone,
    currency: row.currency,
    pinnedGoals: row.pinnedGoalIds as GoalId[],
    history: {
      firstEventAt: publication?.firstEventAt ?? undefined,
      retentionDays: publication?.retentionDays ?? 395,
      visibleDays: (planId ? PLANS[planId].historyDays : null) ?? undefined,
    },
    excludedVisitors: exclusions.count,
    rollups: ready ? { ready: true, gen: publication.rollupGen!, build: publication.rollupBuild!, timezone: row.timezone } : { ready: false },
  } as unknown as SiteHandle;
}
