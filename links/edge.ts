import type { Database } from "@parlor/data";
import { and, eq, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";

import { type LinkNamespace, type LinkRoute, linkNamespaceKey, linkRouteKey } from "../ingest/index.js";
import type { Platform } from "../platform/index.js";
import { links, siteLinkCodes, sites } from "../schema/index.js";
import { targetUrl } from "./rules.js";

/**
 * The link Worker's copy of the links, derived, never edited: one namespace entry per site code
 * (current and retired) and one route entry per short link. Actions publish what they change inside
 * their transaction; the minute sweep (`publishPendingLinks`) writes whatever a crash or a failed
 * KV write left unpublished, found by `publishedAt` lagging the row.
 */

export async function publishSiteCodes(db: Database, platform: Platform, siteId: string): Promise<void> {
  const codes = await db.select().from(siteLinkCodes).where(eq(siteLinkCodes.siteId, siteId));
  await writeCodes(db, platform, codes);
}

export async function publishLinks(db: Database, platform: Platform, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const rows = await db
    .select({ link: links, chId: sites.chId })
    .from(links)
    .innerJoin(sites, eq(sites.id, links.siteId))
    .where(and(inArray(links.id, [...ids]), isNotNull(links.code)));
  await writeRoutes(db, platform, rows);
}

/** A deleted short link stops redirecting: its route goes, so the Worker answers 404 within its cache. */
export async function unpublishLink(platform: Platform, link: { readonly siteId: string; readonly code: string | null }): Promise<void> {
  if (link.code) await platform.edge.delete(linkRouteKey(link.siteId, link.code));
}

const SWEEP_LIMIT = 500;

export async function publishPendingLinks(db: Database, platform: Platform): Promise<{ readonly written: number }> {
  const [codes, routes] = await Promise.all([
    db.select().from(siteLinkCodes).where(isNull(siteLinkCodes.publishedAt)).limit(SWEEP_LIMIT),
    db
      .select({ link: links, chId: sites.chId })
      .from(links)
      .innerJoin(sites, eq(sites.id, links.siteId))
      .where(and(isNotNull(links.code), or(isNull(links.publishedAt), lt(links.publishedAt, links.updatedAt))))
      .limit(SWEEP_LIMIT),
  ]);
  await writeCodes(db, platform, codes);
  await writeRoutes(db, platform, routes);
  return { written: codes.length + routes.length };
}

async function writeCodes(db: Database, platform: Platform, codes: readonly (typeof siteLinkCodes.$inferSelect)[]): Promise<void> {
  if (codes.length === 0) return;
  await Promise.all(codes.map((code) => platform.edge.put(linkNamespaceKey(code.code), JSON.stringify({ v: 1, siteId: code.siteId } satisfies LinkNamespace))));
  await db
    .update(siteLinkCodes)
    .set({ publishedAt: platform.now() })
    .where(inArray(siteLinkCodes.code, codes.map((code) => code.code)));
}

async function writeRoutes(db: Database, platform: Platform, rows: readonly { readonly link: typeof links.$inferSelect; readonly chId: number }[]): Promise<void> {
  if (rows.length === 0) return;
  await Promise.all(rows.flatMap(({ link, chId }) => (link.code ? [platform.edge.put(linkRouteKey(link.siteId, link.code), JSON.stringify(routeOf(link, chId)))] : [])));
  const publishedAt = platform.now();
  await db
    .update(links)
    .set({ publishedAt })
    .where(inArray(links.id, rows.map(({ link }) => link.id)));
}

export function routeOf(link: typeof links.$inferSelect, chId: number): LinkRoute {
  return { v: 1, linkId: link.id, chId, target: targetUrl(link.destination, link.utm, link.id), blocked: link.blockedAt !== null };
}
