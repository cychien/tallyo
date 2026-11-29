import type { Database } from "@parlor/data";
import { and, eq, getTableName, gt, inArray, isNotNull, isNull, lt, notInArray, or, type SQL } from "drizzle-orm";
import { getDomain } from "tldts";

import { PLANS, type PlanId } from "../billing/plans.js";
import { type LinkHost, linkHostKey } from "../ingest/index.js";
import type { Platform } from "../platform/index.js";
import { billingAccounts, linkDomains, type LinkDomainStatus, sites } from "../schema/index.js";
import type { CustomHostname } from "./hostnames.js";
import { CUSTOM_DOMAIN_TARGET } from "./rules.js";
import { bareDomain } from "./utm.js";

/**
 * A site's own short-link domain from end to end: registered as a Cloudflare custom hostname, its
 * edge entry (hostname -> site) written for the link Worker, its status read back from Cloudflare,
 * and everything undone when it is removed, its site deleted, or its org's plan no longer has it.
 * The actions (actions/link-domains.ts) and the minute sweep are its only callers.
 */

export interface DnsRecord {
  readonly type: "CNAME" | "ALIAS" | "TXT";
  /** The record's name relative to the registrable domain, as most DNS providers ask for it: `go`, `@`, `_cf-custom-hostname`. */
  readonly host: string;
  readonly name: string;
  readonly value: string;
}

export interface LinkDomainView {
  readonly hostname: string;
  /** An apex (`brand.com`) points with an ALIAS, ANAME or flattened CNAME and proves ownership with a TXT record; a subdomain needs one CNAME. */
  readonly apex: boolean;
  readonly status: LinkDomainStatus;
  /** Cloudflare's own words (English) on why it is not active yet. */
  readonly problem: string | null;
  /** What to add at the domain's DNS provider. */
  readonly records: readonly DnsRecord[];
  readonly createdAt: string;
  readonly activatedAt: string | null;
  readonly checkedAt: string;
}

type LinkDomainRow = typeof linkDomains.$inferSelect;

const LINK_DOMAIN_PLANS = (Object.keys(PLANS) as PlanId[]).filter((id) => PLANS[id].linkDomain);

export async function linkDomainOf(db: Database, siteId: string): Promise<LinkDomainRow | undefined> {
  const [row] = await db.select().from(linkDomains).where(eq(linkDomains.siteId, siteId)).limit(1);
  return row;
}

/** The hostname a site's short links use now: its own domain once active, else null. */
export async function activeLinkDomain(db: Database, siteId: string): Promise<string | null> {
  const [row] = await db
    .select({ hostname: linkDomains.hostname })
    .from(linkDomains)
    .where(and(eq(linkDomains.siteId, siteId), eq(linkDomains.status, "active")))
    .limit(1);
  return row?.hostname ?? null;
}

export async function hostnameHolder(db: Database, hostname: string): Promise<string | undefined> {
  const [row] = await db.select({ siteId: linkDomains.siteId }).from(linkDomains).where(eq(linkDomains.hostname, hostname)).limit(1);
  return row?.siteId;
}

function relativeHost(name: string, registrable: string): string {
  return name === registrable ? "@" : name.slice(0, -(registrable.length + 1));
}

export function viewOf(row: LinkDomainRow): LinkDomainView {
  const registrable = getDomain(row.hostname) ?? row.hostname;
  const apex = row.hostname === registrable;
  const records: DnsRecord[] = [{ type: apex ? "ALIAS" : "CNAME", host: relativeHost(row.hostname, registrable), name: row.hostname, value: CUSTOM_DOMAIN_TARGET }];
  if (apex && row.ownershipName && row.ownershipValue) {
    records.push({ type: "TXT", host: relativeHost(row.ownershipName, registrable), name: row.ownershipName, value: row.ownershipValue });
  }
  return {
    hostname: row.hostname,
    apex,
    status: row.status,
    problem: row.problem,
    records,
    createdAt: row.createdAt.toISOString(),
    activatedAt: row.activatedAt?.toISOString() ?? null,
    checkedAt: row.checkedAt.toISOString(),
  };
}

function stateColumns(state: CustomHostname, row: Pick<LinkDomainRow, "activatedAt"> | undefined, now: Date) {
  return {
    status: state.status,
    problem: state.problem,
    ownershipName: state.ownership?.name ?? null,
    ownershipValue: state.ownership?.value ?? null,
    checkedAt: now,
    activatedAt: state.status === "active" ? (row?.activatedAt ?? now) : (row?.activatedAt ?? null),
  };
}

/** Registers `hostname` for the site and publishes its edge entry. The caller checked the plan and that the hostname is free. */
export async function addLinkDomain(
  db: Database,
  platform: Platform,
  site: { readonly scope: string; readonly siteId: string },
  hostname: string,
  signal?: AbortSignal,
): Promise<LinkDomainRow> {
  const state = await platform.linkHostnames.create(hostname, signal);
  const now = platform.now();
  try {
    const [row] = await db
      .insert(linkDomains)
      .values({ siteId: site.siteId, scope: site.scope, hostname, providerId: state.id, createdAt: now, ...stateColumns(state, undefined, now) })
      .returning();
    await publishLinkDomain(db, platform, row!);
    return (await linkDomainOf(db, site.siteId))!;
  } catch (error) {
    await platform.linkHostnames.delete(state.id).catch(() => {});
    throw error;
  }
}

/** Reads the domain's status from Cloudflare now; a hostname Cloudflare no longer has is failed. */
export async function refreshLinkDomain(db: Database, platform: Platform, row: LinkDomainRow, signal?: AbortSignal): Promise<LinkDomainRow> {
  const state = (await platform.linkHostnames.get(row.providerId, signal)) ?? { id: row.providerId, status: "failed", problem: "Cloudflare no longer has this hostname. Remove the domain and add it again.", ownership: null };
  const now = platform.now();
  const [updated] = await db.update(linkDomains).set(stateColumns(state, row, now)).where(eq(linkDomains.siteId, row.siteId)).returning();
  return updated!;
}

/** Takes the domain off Cloudflare and the edge, then forgets it. Safe to repeat after a partial failure. */
export async function removeLinkDomain(db: Database, platform: Platform, row: LinkDomainRow, signal?: AbortSignal): Promise<void> {
  await platform.linkHostnames.delete(row.providerId, signal);
  await platform.edge.delete(linkHostKey(row.hostname));
  await db.delete(linkDomains).where(eq(linkDomains.siteId, row.siteId));
}

async function publishLinkDomain(db: Database, platform: Platform, row: LinkDomainRow): Promise<void> {
  const [site] = await db.select({ domain: sites.domain }).from(sites).where(eq(sites.id, row.siteId)).limit(1);
  if (!site) return;
  const entry: LinkHost = { v: 1, siteId: row.siteId, home: `https://${bareDomain(site.domain)}` };
  await platform.edge.put(linkHostKey(row.hostname), JSON.stringify(entry));
  await db.update(linkDomains).set({ publishedAt: platform.now() }).where(eq(linkDomains.siteId, row.siteId));
}

const MINUTE = 60_000;
const SWEEP_LIMIT = 50;
/** How long after its last check each domain is checked again: often while a new one waits for DNS, rarely once settled. */
export const RECHECK = {
  newPending: MINUTE,
  pending: 10 * MINUTE,
  unsettled: 60 * MINUTE,
  active: 6 * 60 * MINUTE,
} as const;
const NEW_FOR = 60 * MINUTE;

/**
 * The minute job's part: removes the domains whose site was deleted or whose org's plan no longer
 * has them, writes edge entries a failed write left out, and reads the status of domains due a
 * check. Pages showing a domain or its links refresh when anything here changed it.
 */
export async function sweepLinkDomains(db: Database, platform: Platform): Promise<{ readonly removed: number; readonly checked: number }> {
  const now = platform.now();
  const touched = new Set<string>();

  const unwanted = await db
    .select({ domain: linkDomains })
    .from(linkDomains)
    .innerJoin(sites, eq(sites.id, linkDomains.siteId))
    .leftJoin(billingAccounts, eq(billingAccounts.scope, linkDomains.scope))
    .where(or(isNotNull(sites.deletedAt), isNull(billingAccounts.planId), notInArray(billingAccounts.planId, LINK_DOMAIN_PLANS)))
    .limit(SWEEP_LIMIT);
  let removed = 0;
  for (const { domain } of unwanted) {
    try {
      await removeLinkDomain(db, platform, domain);
      touched.add(domain.scope);
      removed += 1;
    } catch (error) {
      console.error(JSON.stringify({ event: "link_domain_remove_failed", site: domain.siteId, error: String(error) }));
    }
  }

  for (const row of await db.select().from(linkDomains).where(isNull(linkDomains.publishedAt)).limit(SWEEP_LIMIT)) {
    await publishLinkDomain(db, platform, row).catch((error: unknown) => console.error(JSON.stringify({ event: "link_domain_publish_failed", site: row.siteId, error: String(error) })));
  }

  const before = (ms: number) => new Date(now.getTime() - ms);
  const due: SQL = or(
    and(eq(linkDomains.status, "pending"), lt(linkDomains.checkedAt, before(RECHECK.newPending)), gt(linkDomains.createdAt, before(NEW_FOR))),
    and(eq(linkDomains.status, "pending"), lt(linkDomains.checkedAt, before(RECHECK.pending))),
    and(inArray(linkDomains.status, ["moved", "failed"]), lt(linkDomains.checkedAt, before(RECHECK.unsettled))),
    and(eq(linkDomains.status, "active"), lt(linkDomains.checkedAt, before(RECHECK.active))),
  )!;
  const rows = await db.select().from(linkDomains).where(due).orderBy(linkDomains.checkedAt).limit(SWEEP_LIMIT);
  let checked = 0;
  for (const row of rows) {
    try {
      const updated = await refreshLinkDomain(db, platform, row);
      checked += 1;
      if (updated.status !== row.status || updated.problem !== row.problem) touched.add(row.scope);
    } catch (error) {
      console.error(JSON.stringify({ event: "link_domain_check_failed", site: row.siteId, error: String(error) }));
    }
  }

  for (const scope of touched) {
    await platform.announce(scope, [[getTableName(linkDomains)]]).catch((error: unknown) => console.error(JSON.stringify({ event: "link_domain_announce_failed", scope, error: String(error) })));
  }
  return { removed, checked };
}
