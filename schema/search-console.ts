import { date, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { siteScopeFk } from "./sites.js";

/**
 * A site's link to Google Search Console: the Google account that granted read access, its refresh
 * token sealed (search-console/secrets.ts), the property read, and how far the import has come.
 * `syncedFrom`..`syncedTo` is the run of Google days imported so far; the import walks back from
 * the newest day until Google's 16 months are in (again once a day in the first week, as Google may
 * fill a newly verified property's history late), then keeps the last days fresh.
 */
export const searchConsoleConnections = pgTable(
  "search_console_connections",
  {
    siteId: text("site_id").primaryKey(),
    scope: text("scope").notNull(),
    googleEmail: text("google_email").notNull(),
    refreshToken: text("refresh_token").notNull(),
    /** `sc-domain:example.com` or `https://www.example.com/`; null until one is picked. */
    property: text("property"),
    connectedBy: text("connected_by").notNull(),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
    /** Google refused the grant (revoked, or the account lost the property): reads stop until reconnected. */
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    syncedFrom: date("synced_from", { mode: "string" }),
    syncedTo: date("synced_to", { mode: "string" }),
    /** The newest day the walk back through history has yet to fetch; null once 16 months are in. */
    backfillTo: date("backfill_to", { mode: "string" }),
    /** When the current walk back started; in the first week a finished walk starts again a day later. */
    historyPassAt: timestamp("history_pass_at", { withTimezone: true }),
    /** When the newest days were last fetched again; Google keeps filling them for about three days. */
    refreshedAt: timestamp("refreshed_at", { withTimezone: true }),
    /** The import job takes the site up again from then: at once while history is missing, hours later once current, an hour after a failure. */
    syncAfter: timestamp("sync_after", { withTimezone: true }).notNull().defaultNow(),
    lastError: text("last_error"),
  },
  (table) => [siteScopeFk([table.scope, table.siteId], "search_console_connections_site_fk")],
);
