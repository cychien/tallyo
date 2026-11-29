import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { siteScopeFk } from "./sites.js";

/** The UTM parameters a link adds to its destination; an absent one is not added. */
export interface LinkUtm {
  readonly source?: string;
  readonly medium?: string;
  readonly campaign?: string;
  readonly content?: string;
  readonly term?: string;
}

/**
 * A site's codes on the short domain (`tallyo.link/<code>/...`), one namespace across all sites.
 * The current code has no `retiredAt`; a renamed site keeps its old codes as aliases forever, so a
 * link already shared or printed never stops resolving and no other site can take the code.
 */
export const siteLinkCodes = pgTable(
  "site_link_codes",
  {
    code: text("code").primaryKey(),
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    /** When the edge last received this code's route; null or older than the row means it must be written again. */
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("site_link_codes_current_idx").on(table.siteId).where(sql`${table.retiredAt} IS NULL`),
    siteScopeFk([table.scope, table.siteId], "site_link_codes_site_fk"),
  ],
);

/**
 * A link a site shares: its destination with `utm`. A short link also has a `code` and a `name`:
 * `tallyo.link/<site code>/<code>` redirects to the destination with `utm` and `_tl=<id>` added, and
 * the visit it starts carries the id as its `link` (ingest). A link without a code is a UTM URL saved
 * from UTM 產生器, shared as is. Archiving keeps a short link redirecting wherever it was already
 * shared; deleting removes the row, its route and its place in UTM 產生器's list, and frees its code
 * and its room in the plan. The visits it brought stay in reports, under a deleted link.
 */
export const links = pgTable(
  "links",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    code: text("code"),
    name: text("name"),
    destination: text("destination").notNull(),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    utm: jsonb("utm").$type<LinkUtm>().notNull().default({}),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** Set when a safety check found the destination unsafe: the link stops redirecting until it is changed. */
    blockedAt: timestamp("blocked_at", { withTimezone: true }),
    blockedReason: text("blocked_reason"),
    /** When the edge last received this link's route; older than `updatedAt` means it must be written again. */
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("links_code_idx").on(table.siteId, table.code),
    /** A UTM URL is saved once: saving the same destination and UTM again updates that one. */
    uniqueIndex("links_saved_url_idx").on(table.siteId, table.destination, table.utm).where(sql`${table.code} IS NULL AND ${table.archivedAt} IS NULL`),
    index("links_site_idx").on(table.scope, table.siteId),
    siteScopeFk([table.scope, table.siteId], "links_site_fk"),
    check("links_short_named", sql`(${table.code} IS NULL) = (${table.name} IS NULL)`),
  ],
);

/**
 * - pending: waiting for the customer's DNS to point at the short domain and the certificate to be issued.
 * - active: serving the site's short links over HTTPS.
 * - moved: was active, but its DNS no longer points at the short domain.
 * - failed: Cloudflare refused the hostname or its certificate.
 */
export type LinkDomainStatus = "pending" | "active" | "moved" | "failed";

/**
 * A site's own domain for its short links (`go.brand.com/<code>`), at most one per site, served by
 * the link Worker through a Cloudflare for SaaS custom hostname on the short domain's zone. The
 * short domain's URLs keep working beside it. It serves links only once its ownership TXT record is
 * seen, so a registration made ahead of the domain's owner never captures the domain. Removed when the org's
 * plan no longer includes it, or when it never turned active within LINK_DOMAIN_PENDING_DAYS.
 */
export const linkDomains = pgTable(
  "link_domains",
  {
    siteId: text("site_id").primaryKey(),
    scope: text("scope").notNull(),
    hostname: text("hostname").notNull(),
    /** Cloudflare's id of the custom hostname. */
    providerId: text("provider_id").notNull(),
    status: text("status").$type<LinkDomainStatus>().notNull().default("pending"),
    /** Why it is not active yet, as Cloudflare last said; null when it said nothing. */
    problem: text("problem"),
    /** The TXT record that proves this registration's claim to the domain; its value is new for every registration. */
    ownershipName: text("ownership_name"),
    ownershipValue: text("ownership_value"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    /** When the ownership TXT record was first seen in public DNS; the domain serves no link before it. */
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
    /** When the edge received this hostname's entry, written once the domain turns active; null before that, or when a write failed. */
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("link_domains_hostname_idx").on(table.hostname), index("link_domains_scope_idx").on(table.scope), siteScopeFk([table.scope, table.siteId], "link_domains_site_fk")],
);
