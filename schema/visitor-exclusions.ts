import { pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

import { siteScopeFk } from "./sites.js";

/**
 * A person the site's admins took out of its numbers: every report, list and widget leaves out
 * their events, on every device merged into them. Restoring deletes the row and brings them back.
 * The name and place are kept as they were when excluded, for the list that restores them.
 */
export const visitorExclusions = pgTable(
  "visitor_exclusions",
  {
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    /** The person id (a UInt64 in decimal), as `listVisitors` and `getVisitor` name the visitor. */
    personId: text("person_id").notNull(),
    userId: text("user_id"),
    anonymousId: text("anonymous_id"),
    country: text("country").notNull().default(""),
    city: text("city").notNull().default(""),
    excludedBy: text("excluded_by").notNull(),
    excludedAt: timestamp("excluded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.scope, table.siteId, table.personId] }),
    siteScopeFk([table.scope, table.siteId], "visitor_exclusions_site_fk"),
  ],
);
