import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, eq, isNull } from "drizzle-orm";

import { edgePublications } from "../schema/edge.js";
import { sites } from "../schema/sites.js";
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
  /** The goals the overview pins, at most three, in order (D9). */
  readonly pinnedGoals: readonly GoalId[];
  /** Where "All time" starts (AT-D2): the first stored event, and the plan's retention, which cuts it. */
  readonly history: SiteHistory;
  /** Whether visit rollups of the site's current calendar are complete and admitted (edge/data-plane.ts). */
  readonly rollups: RollupReadiness;
  readonly [resolved]: true;
}

export interface SiteHistory {
  /** The first stored event, undefined while the site has none. */
  readonly firstEventAt: Date | undefined;
  readonly retentionDays: number;
}

/**
 * A ready site's rollups are trusted for its current calendar generation (whose timezone is the
 * site's) and build: rows of build 0 and of this build.
 */
export type RollupReadiness =
  | { readonly ready: false }
  | { readonly ready: true; readonly gen: number; readonly build: number; readonly timezone: string };

/**
 * Loads the site only if it belongs to `scope`'s org and is not deleted, in one query.
 * A site of another org answers `not_found`, never `forbidden`, so ids are not probeable (A12).
 */
export async function resolveSite(
  db: Database,
  scope: OrgScope,
  siteId: SiteId,
): Promise<SiteHandle> {
  const [found] = await db
    .select({ site: sites, publication: edgePublications })
    .from(sites)
    .leftJoin(edgePublications, eq(edgePublications.siteId, sites.id))
    .where(and(eq(sites.id, siteId), eq(sites.scope, formatScope(scope)), isNull(sites.deletedAt)))
    .limit(1);
  if (!found) throw new ActionError("not_found", `No site ${siteId} in this organization.`);
  return siteHandleOf(found.site, found.publication);
}

/** Internal to tenancy: the handle of a row `resolveSite` just loaded for the caller's org. */
function siteHandleOf(row: typeof sites.$inferSelect, publication: typeof edgePublications.$inferSelect | null): SiteHandle {
  const ready = publication?.rollupGen != null && publication.rollupBuild != null && publication.rollupGen === row.calendarGen;
  return {
    id: row.id as SiteId,
    orgId: (parseScope(row.scope) as OrgScope).orgId,
    chId: row.chId as ChSiteId,
    name: row.name,
    domain: row.domain,
    timezone: row.timezone,
    currency: row.currency,
    pinnedGoals: row.pinnedGoalIds as GoalId[],
    history: { firstEventAt: publication?.firstEventAt ?? undefined, retentionDays: publication?.retentionDays ?? 395 },
    rollups: ready ? { ready: true, gen: publication.rollupGen!, build: publication.rollupBuild!, timezone: row.timezone } : { ready: false },
  } as unknown as SiteHandle;
}
