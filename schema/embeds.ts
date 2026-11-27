import { index, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import type { WidgetKind, WidgetSpec } from "../embeds/types.js";
import { siteScopeFk } from "./sites.js";

/**
 * A widget a site placed on its pages (分享與嵌入): its kind and options, behind an id that the
 * snippet carries (`<div data-tallyo="emb_...">`), so a visitor cannot ask for data the owner did
 * not choose to show. Copying the same kind and options again reuses the row (`specKey`); a revoked
 * embed stops answering.
 */
export const embeds = pgTable(
  "embeds",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    kind: text("kind").$type<WidgetKind>().notNull(),
    options: jsonb("options").$type<WidgetSpec["options"]>().notNull(),
    specKey: text("spec_key").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("embeds_spec_idx").on(table.scope, table.siteId, table.specKey),
    siteScopeFk([table.scope, table.siteId], "embeds_site_fk"),
  ],
);

/**
 * A widget shared to social media: the 1:1 image made when it was shared, kept as a data URL
 * (Parlor has no file storage) and shown at `gettallyo.com/s/<id>` with that image as its preview.
 */
export const shareLinks = pgTable(
  "share_links",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    kind: text("kind").$type<WidgetKind>().notNull(),
    options: jsonb("options").$type<WidgetSpec["options"]>().notNull(),
    image: text("image").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("share_links_site_idx").on(table.scope, table.siteId), siteScopeFk([table.scope, table.siteId], "share_links_site_fk")],
);
