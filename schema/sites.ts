import {
  type AnyPgColumn,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import type { Matcher } from "../analytics/index.js";
import type { Currency } from "../ingest/index.js";
import { orgScopeFk } from "./orgs.js";

export const sites = pgTable(
  "sites",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    /** The site's key in ClickHouse (UInt32). Internal: never in an action's input or output. */
    chId: serial("ch_id").notNull().unique(),
    /** `data-site` in the script tag. Public by design. */
    publicKey: text("public_key").notNull(),
    name: text("name").notNull(),
    domain: text("domain").notNull(),
    timezone: text("timezone").notNull(),
    calendarGen: integer("calendar_gen").notNull().default(1),
    currency: text("currency").$type<Currency>().notNull(),
    excludedIps: jsonb("excluded_ips").$type<string[]>().notNull().default([]),
    excludedHostnames: jsonb("excluded_hostnames").$type<string[]>().notNull().default([]),
    /** Page rules (ingest/paths.ts): when any are listed, only these paths' pageviews count. */
    trackedPaths: jsonb("tracked_paths").$type<string[]>().notNull().default([]),
    excludedPaths: jsonb("excluded_paths").$type<string[]>().notNull().default([]),
    /** D51: host suffixes added to the built-in unwanted referrers (ingest UNWANTED_REFERRERS). */
    unwantedReferrers: jsonb("unwanted_referrers").$type<string[]>().notNull().default([]),
    pinnedGoalIds: jsonb("pinned_goal_ids").$type<string[]>().notNull().default([]),
    /** 分享與嵌入: the color every embed and share image of the site is drawn in, `#rrggbb`; null is Tallyo's green. */
    embedAccent: text("embed_accent"),
    /** SHA-256 hex of server ingest secrets; two while rotating. */
    ingestSecretHashes: jsonb("ingest_secret_hashes").$type<string[]>().notNull().default([]),
    /** SHA-256 hex of the secret the app derives to send a revenue connection's orders (revenue/ingest-key.ts); null with none. */
    revenueIngestHash: text("revenue_ingest_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Stops collection and frees the plan's seat; reports are hidden and the data kept until it is restored. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** Soft delete: the row and its analytics data are kept, unreachable. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("sites_public_key_idx").on(table.publicKey),
    index("sites_scope_idx").on(table.scope),
    unique("sites_scope_id_key").on(table.scope, table.id),
    orgScopeFk([table.scope], "sites_scope_fk"),
  ],
);

/** The composite key every site child carries: the row belongs to the site and to its org. */
export const siteScopeFk = (columns: readonly [AnyPgColumn, AnyPgColumn], name: string) =>
  foreignKey({ columns: [...columns], foreignColumns: [sites.scope, sites.id], name }).onDelete("cascade");

/**
 * D9: goals are created and deleted, never edited. Deleting stamps `deleted_at` and keeps the row,
 * so a saved report that used the goal can say which goal is gone (A11).
 */
export const goals = pgTable(
  "goals",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    name: text("name").notNull(),
    matcher: jsonb("matcher").$type<Matcher>().notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Set while the goal is put away: it is not counted, offered or computed, and restoring brings it back as it was. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("goals_site_idx").on(table.scope, table.siteId),
    siteScopeFk([table.scope, table.siteId], "goals_site_fk"),
  ],
);
