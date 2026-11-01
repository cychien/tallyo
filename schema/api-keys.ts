import { boolean, index, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import type { KeyRole } from "../tenancy/index.js";
import { orgScopeFk } from "./orgs.js";

/**
 * D21 org API keys for outside agents and programs. The secret is shown once at creation; only
 * its SHA-256 is stored. A key acts in its org with its role and nothing else.
 */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    name: text("name").notNull(),
    role: text("role").$type<KeyRole>().notNull(),
    /** First characters of the key, to recognize it in a list: `tly_live_3Jd9`. */
    displayPrefix: text("display_prefix").notNull(),
    secretHash: text("secret_hash").notNull(),
    /**
     * The owner let this key run confirm-gated actions (deletes, rotations) with nobody to approve
     * them. Off by default: such calls are refused (D38 confirmation policy).
     */
    unattended: boolean("unattended").notNull().default(false),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("api_keys_secret_idx").on(table.secretHash),
    index("api_keys_scope_idx").on(table.scope),
    orgScopeFk([table.scope], "api_keys_scope_fk"),
  ],
);
