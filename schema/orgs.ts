import {
  type AnyPgColumn,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import type { Role } from "../tenancy/index.js";

/**
 * Every Tallyo table has `scope`: the org's scope string (`org:<org id>`, tenancy/scope.ts), the
 * same value Parlor passes as `ctx.scope`. Every query filters by it; a spec fails when a table in
 * `schema/` lacks it. `scope` is also a foreign key to `orgs.scope`, and a site's children carry a
 * composite key `(scope, site_id)` to `sites (scope, id)`, so a row cannot be attached to a site
 * of another org even by an action that got the scope wrong (A12), and deleting an org cascades.
 */

export const orgScopeFk = (columns: readonly [AnyPgColumn], name: string) =>
  foreignKey({ columns: [...columns], foreignColumns: [orgs.scope], name }).onDelete("cascade");

export const orgs = pgTable("orgs", {
  id: text("id").primaryKey(),
  scope: text("scope").notNull().unique(),
  name: text("name").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Avatars live beside their org and site rows, not in them: an avatar is up to 100 KB, and the
 * rows are read on every site action and by the minute job's sweeps.
 */
export const orgAvatars = pgTable(
  "org_avatars",
  {
    scope: text("scope").primaryKey(),
    /** A `data:image/(png|jpeg|webp);base64,` URL (actions/avatars.ts). */
    image: text("image").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [orgScopeFk([table.scope], "org_avatars_scope_fk")],
);

export const memberships = pgTable(
  "memberships",
  {
    scope: text("scope").notNull(),
    userId: text("user_id").notNull(),
    role: text("role").$type<Role>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.scope, table.userId] }),
    index("memberships_user_idx").on(table.userId),
    orgScopeFk([table.scope], "memberships_scope_fk"),
  ],
);

export const invitations = pgTable(
  "invitations",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    email: text("email").notNull(),
    role: text("role").$type<Role>().notNull(),
    /** SHA-256 of the emailed token; the token itself is never stored. */
    tokenHash: text("token_hash").notNull(),
    invitedBy: text("invited_by").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("invitations_token_idx").on(table.tokenHash),
    index("invitations_scope_idx").on(table.scope),
    orgScopeFk([table.scope], "invitations_scope_fk"),
  ],
);
