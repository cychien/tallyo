import { sql } from "drizzle-orm";
import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "./auth.js";
import { orgScopeFk } from "./orgs.js";
import { siteScopeFk } from "./sites.js";

/**
 * Avatars live beside their org, site and user rows, not in them: an avatar is up to 100 KB, and
 * those rows are read on every action and by the minute job's sweeps. Lists read only `hash`,
 * which names the image in its URL (avatars/); `image` is read when a browser asks for that URL.
 */
const avatarColumns = {
  /** A `data:image/(png|jpeg|webp);base64,` URL (avatars/). */
  image: text("image").notNull(),
  hash: text("hash")
    .notNull()
    .generatedAlwaysAs(sql`md5(image)`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const orgAvatars = pgTable("org_avatars", { scope: text("scope").primaryKey(), ...avatarColumns }, (table) => [
  orgScopeFk([table.scope], "org_avatars_scope_fk"),
]);

export const siteAvatars = pgTable(
  "site_avatars",
  { siteId: text("site_id").primaryKey(), scope: text("scope").notNull(), ...avatarColumns },
  (table) => [siteScopeFk([table.scope, table.siteId], "site_avatars_site_fk")],
);

/** The image a person uploaded, in their own scope (`user:<id>`): it is the same in every org. */
export const userAvatars = pgTable("user_avatars", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  scope: text("scope").notNull(),
  ...avatarColumns,
});
