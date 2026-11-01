import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, eq, isNull } from "drizzle-orm";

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
  readonly [resolved]: true;
}

/**
 * Loads the site only if it belongs to `scope`'s org and is not deleted, in one query.
 * A site of another org answers `not_found`, never `forbidden`, so ids are not probeable (A12).
 */
export async function resolveSite(
  db: Database,
  scope: OrgScope,
  siteId: SiteId,
): Promise<SiteHandle> {
  const [row] = await db
    .select()
    .from(sites)
    .where(and(eq(sites.id, siteId), eq(sites.scope, formatScope(scope)), isNull(sites.deletedAt)))
    .limit(1);
  if (!row) throw new ActionError("not_found", `No site ${siteId} in this organization.`);
  return siteHandleOf(row);
}

/** Internal to tenancy: the handle of a row `resolveSite` just loaded for the caller's org. */
function siteHandleOf(row: typeof sites.$inferSelect): SiteHandle {
  return {
    id: row.id as SiteId,
    orgId: (parseScope(row.scope) as OrgScope).orgId,
    chId: row.chId as ChSiteId,
    name: row.name,
    domain: row.domain,
    timezone: row.timezone,
    currency: row.currency,
    pinnedGoals: row.pinnedGoalIds as GoalId[],
  } as unknown as SiteHandle;
}
