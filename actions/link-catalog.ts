import type { Database } from "@parlor/data";
import { and, eq } from "drizzle-orm";

import type { LinkCatalog } from "../analytics/index.js";
import { linkOwners, links } from "../schema/index.js";
import { formatScope, type SiteHandle } from "../tenancy/index.js";

/** A site's links as reports read them, archived ones included (their visits still count), in one query scoped by the site's org. */
export async function linkCatalog(db: Database, site: SiteHandle): Promise<LinkCatalog> {
  const rows = await db
    .select({ id: links.id, name: links.name, ownerId: links.ownerId, ownerName: linkOwners.name, tags: links.tags })
    .from(links)
    .leftJoin(linkOwners, eq(linkOwners.id, links.ownerId))
    .where(and(eq(links.scope, formatScope({ kind: "org", orgId: site.orgId })), eq(links.siteId, site.id)));
  return {
    links: rows.map((row) => ({ id: row.id, name: row.name, ownerId: row.ownerId ?? "", ownerName: row.ownerName ?? "", tags: row.tags })),
  };
}
