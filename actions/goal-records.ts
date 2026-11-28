import type { Database } from "@parlor/data";
import { and, eq, inArray } from "drizzle-orm";

import type { GoalRecord } from "../analytics/index.js";
import { goals } from "../schema/index.js";
import { formatScope, type GoalId, type SiteHandle } from "../tenancy/index.js";

/** A site's goals by id, tombstones and archived ones included, in one query scoped by the site's org. */
export async function goalRecords(db: Database, site: SiteHandle, ids: readonly GoalId[]): Promise<readonly GoalRecord[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select()
    .from(goals)
    .where(and(eq(goals.scope, formatScope({ kind: "org", orgId: site.orgId })), eq(goals.siteId, site.id), inArray(goals.id, [...ids])));
  return rows.map((row) => ({ id: row.id as GoalId, name: row.name, matcher: row.matcher, deletedAt: row.deletedAt, archivedAt: row.archivedAt }));
}
