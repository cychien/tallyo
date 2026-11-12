import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "./auth.js";
import { orgScopeFk } from "./orgs.js";
import { siteScopeFk } from "./sites.js";

/**
 * One notification a person sees in the bell and on their phones (docs/notifications.md). `scope`
 * is the org the news is about, so it goes with the org; `facts` is the kind's own shape, merged
 * while the notification is open (`openUntil`).
 */
export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    siteId: text("site_id"),
    kind: text("kind").notNull(),
    /** Signals of one group merge into one notification while it is open: kind and site. */
    groupKey: text("group_key").notNull(),
    facts: jsonb("facts").$type<Record<string, unknown>>().notNull(),
    count: integer("count").notNull().default(1),
    firstAt: timestamp("first_at", { withTimezone: true }).notNull(),
    lastAt: timestamp("last_at", { withTimezone: true }).notNull(),
    openUntil: timestamp("open_until", { withTimezone: true }).notNull(),
    /** `count` when it was last pushed; a closed notification above it pushes its summary once. */
    pushedCount: integer("pushed_count").notNull().default(0),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [
    index("notifications_user_idx").on(table.userId, table.lastAt),
    index("notifications_group_idx").on(table.userId, table.groupKey, table.openUntil),
    index("notifications_unpushed_idx").on(table.openUntil).where(sql`pushed_count < count`),
    orgScopeFk([table.scope], "notifications_scope_fk"),
    siteScopeFk([table.scope, table.siteId], "notifications_site_fk"),
  ],
);

/** The exactly-once gate: a signal's key is written once; an expired key may recur. */
export const notificationSignals = pgTable(
  "notification_signals",
  {
    scope: text("scope").notNull(),
    key: text("key").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.scope, table.key] }), index("notification_signals_expiry_idx").on(table.expiresAt), orgScopeFk([table.scope], "notification_signals_scope_fk")],
);

/** How far each site's events were read for notifications, by ClickHouse `inserted_at`. */
export const notificationCursors = pgTable(
  "notification_cursors",
  {
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    readThrough: timestamp("read_through", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.scope, table.siteId] }), siteScopeFk([table.scope, table.siteId], "notification_cursors_site_fk")],
);

/** A person's choices, the same in every org: kinds they turned on or off against the defaults. */
export const notificationSettings = pgTable("notification_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  scope: text("scope").notNull(),
  kinds: jsonb("kinds").$type<Record<string, boolean>>().notNull().default({}),
});

/** A Web Push subscription of one installed Tallyo on a phone. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    scope: text("scope").notNull(),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    /** What the person sees in settings, such as iPhone or Android. */
    device: text("device").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
  },
  (table) => [index("push_subscriptions_user_idx").on(table.userId)],
);
