import type { Database } from "@parlor/data";

import type { GoalRecord } from "../analytics/index.js";
import type { GoalId, SiteHandle } from "../tenancy/index.js";

/** A site's goals by id, tombstones included, in one query scoped by the site's org. */
export async function goalRecords(
  db: Database,
  site: SiteHandle,
  ids: readonly GoalId[],
): Promise<readonly GoalRecord[]> {
  // TODO: select from goals where scope = org scope of site.orgId and site_id = site.id and id in ids
  void db;
  void site;
  void ids;
  throw new Error("not implemented");
}
