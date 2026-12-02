import { bigint, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { orgScopeFk } from "./orgs.js";

/**
 * What `edge/` last wrote to KV and ClickHouse for each site, as a fingerprint of the projection.
 * The projection is derived from `sites` and `billing_accounts` on every sweep; a site is written
 * again only when its fingerprint changed. Owned by `edge/` alone.
 */
export const edgePublications = pgTable(
  "edge_publications",
  {
    siteId: text("site_id").primaryKey(),
    scope: text("scope").notNull(),
    fingerprint: text("fingerprint").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    retentionDays: integer("retention_days").notNull().default(395),
    firstEventAt: timestamp("first_event_at", { withTimezone: true }),
    rollupGen: integer("rollup_gen"),
    rollupBuild: bigint("rollup_build", { mode: "number" }),
    /** `exclusionsKey` of the visitor exclusions the pipeline has applied in ClickHouse, "pending" while one is not; rollups are read only when it matches the site's. */
    exclusionsApplied: text("exclusions_applied").notNull().default(""),
  },
  (table) => [orgScopeFk([table.scope], "edge_publications_scope_fk")],
);
