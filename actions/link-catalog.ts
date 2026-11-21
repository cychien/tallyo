import type { Database } from "@parlor/data";
import { and, eq, isNotNull } from "drizzle-orm";

import type { LinkCatalog } from "../analytics/index.js";
import { links } from "../schema/index.js";
import { formatScope, type SiteHandle } from "../tenancy/index.js";

/**
 * A site's short links as reports read them, archived ones included (their visits still count), in
 * one query scoped by the site's org. Saved UTM URLs have no code, so no visit carries their id.
 */
export async function linkCatalog(db: Database, site: SiteHandle): Promise<LinkCatalog> {
  const rows = await db
    .select({ id: links.id, name: links.name, tags: links.tags })
    .from(links)
    .where(and(eq(links.scope, formatScope({ kind: "org", orgId: site.orgId })), eq(links.siteId, site.id), isNotNull(links.code)));
  return { links: rows.map((row) => ({ id: row.id, name: row.name ?? "", tags: row.tags })) };
}
