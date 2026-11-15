import { pgTable, text } from "drizzle-orm/pg-core";

import { user } from "./auth.js";

/**
 * A person's settings that hold in every org, in their own scope (`user:<id>`). `locale` is the
 * language they last used Tallyo in: what their emails and push notifications are written in.
 */
export const userPreferences = pgTable("user_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  scope: text("scope").notNull(),
  locale: text("locale").notNull(),
});
