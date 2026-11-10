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
    /** D51: host suffixes added to the built-in unwanted referrers (ingest UNWANTED_REFERRERS). */
    unwantedReferrers: jsonb("unwanted_referrers").$type<string[]>().notNull().default([]),
    pinnedGoalIds: jsonb("pinned_goal_ids").$type<string[]>().notNull().default([]),
    /** SHA-256 hex of server ingest secrets; two while rotating. */
    ingestSecretHashes: jsonb("ingest_secret_hashes").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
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

/** A site's avatar, kept out of `sites` like `org_avatars`. */
export const siteAvatars = pgTable(
  "site_avatars",
  {
    siteId: text("site_id").primaryKey(),
    scope: text("scope").notNull(),
    image: text("image").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [siteScopeFk([table.scope, table.siteId], "site_avatars_site_fk")],
);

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
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("goals_site_idx").on(table.scope, table.siteId),
    siteScopeFk([table.scope, table.siteId], "goals_site_fk"),
  ],
);
