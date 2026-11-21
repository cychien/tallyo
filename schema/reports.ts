import { boolean, index, json, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

import type { QueryResult, Range, ReportDefinitionInput } from "../analytics/index.js";
import { siteScopeFk } from "./sites.js";

/**
 * The app card a chart was saved from, so the report draws it as that card with its tabs and
 * selects; `map` is the regions card on its map tab, the one card a definition cannot tell apart.
 */
export const CHART_VIEWS = ["acquisition", "map", "geo", "heatmap", "pages", "devices", "events"] as const;
export type ChartView = (typeof CHART_VIEWS)[number];

/** One chart of a saved report: its title, its definition as written, and the card it came from. */
export interface StoredChart {
  readonly title: string;
  readonly definition: ReportDefinitionInput;
  readonly view?: ChartView;
}

/**
 * D22. A saved report stores a report definition as the caller wrote it (relative ranges stay
 * relative) and re-parses it on every run, so a definition that no longer parses after a model
 * change surfaces as an issue instead of a crash. A report of several charts lists them all in
 * `charts`, the first one's definition also in `definition`; a single chart leaves `charts` empty
 * unless it names the card it came from.
 * A funnel is a report of one funnel chart with no `funnelId`; a report of a funnel under its own
 * range and filters names it in `funnelId`, runs on its current steps and goes when it is deleted.
 */
export const reports = pgTable(
  "reports",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    /** Pinned for the whole org, per site. */
    pinned: boolean("pinned").notNull().default(false),
    definition: jsonb("definition").$type<ReportDefinitionInput>().notNull(),
    charts: jsonb("charts").$type<StoredChart[]>().notNull().default([]),
    funnelId: text("funnel_id"),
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

/**
 * The last result of each report a site's viewers or agents ran, shared by the whole org, so a
 * report opens at once and refreshes in the background (actions/snapshots.ts). `key` is the
 * engine's `PreparedQuery.key`: a changed definition, goal, window or site setting is another key.
 */
export const reportSnapshots = pgTable(
  "report_snapshots",
  {
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    key: text("key").notNull(),
    /** `json`, not `jsonb`: kept byte for byte as the engine shaped it, key order included. */
    result: json("result").$type<QueryResult>().notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    refreshStartedAt: timestamp("refresh_started_at", { withTimezone: true }),
    refreshFailedAt: timestamp("refresh_failed_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.scope, table.siteId, table.key] }),
    index("report_snapshots_computed_at_idx").on(table.computedAt),
    siteScopeFk([table.scope, table.siteId], "report_snapshots_site_fk"),
  ],
);
