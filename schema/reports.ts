import { index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import type { Range, ReportDefinitionInput } from "../analytics/index.js";
import { siteScopeFk } from "./sites.js";

/**
 * D22. A saved report stores a report definition as the caller wrote it (relative ranges stay
 * relative) and re-parses it on every run, so a definition that no longer parses after a model
 * change surfaces as an issue instead of a crash.
 */
export const reports = pgTable(
  "reports",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    name: text("name").notNull(),
    definition: jsonb("definition").$type<ReportDefinitionInput>().notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("reports_site_idx").on(table.scope, table.siteId),
    siteScopeFk([table.scope, table.siteId], "reports_site_fk"),
  ],
);

export interface DashboardWidget {
  readonly reportId: string;
  readonly size: "s" | "m" | "l";
}

/** A dashboard is an ordered list of saved reports run over one shared range. */
export const dashboards = pgTable(
  "dashboards",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    name: text("name").notNull(),
    range: jsonb("range").$type<Range>().notNull(),
    widgets: jsonb("widgets").$type<DashboardWidget[]>().notNull().default([]),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("dashboards_site_idx").on(table.scope, table.siteId),
    siteScopeFk([table.scope, table.siteId], "dashboards_site_fk"),
  ],
);
