import { sql } from "drizzle-orm";
import { foreignKey, index, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { siteScopeFk } from "./sites.js";

/** The UTM parameters a tracking link adds to its destination; an absent one is not added. */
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

/** Who a link was made for (an influencer, a medium, one of the site's own channels): a dimension links roll up into. */
export const linkOwners = pgTable(
  "link_owners",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    name: text("name").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("link_owners_name_idx").on(table.siteId, sql`lower(${table.name})`),
    siteScopeFk([table.scope, table.siteId], "link_owners_site_fk"),
  ],
);

/**
 * A tracking link: `tallyo.link/<site code>/<code>` redirects to `destination` with `utm` and
 * `_tl=<id>` added, and the visit it starts carries the id as its `link` (ingest). Links are
 * archived, never deleted, because a deleted one would break wherever it was already shared.
 */
export const links = pgTable(
  "links",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    destination: text("destination").notNull(),
    ownerId: text("owner_id"),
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
    index("links_site_idx").on(table.scope, table.siteId),
    siteScopeFk([table.scope, table.siteId], "links_site_fk"),
    foreignKey({ columns: [table.ownerId], foreignColumns: [linkOwners.id], name: "links_owner_fk" }).onDelete("set null"),
  ],
);
