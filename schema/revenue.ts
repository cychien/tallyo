import { index, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { siteScopeFk } from "./sites.js";

export type RevenueProvider = "polar" | "teachable";

/**
 * A site's link to a payment or course platform whose orders become its revenue (revenue/).
 * `credential` is the platform's token, sealed (platform/sealer.ts). Polar pushes orders to a
 * webhook endpoint Tallyo created there, signed with `webhookSecret` (sealed); Teachable has no
 * webhook to create, so the minute job reads its new transactions from `cursor` on.
 */
export const revenueConnections = pgTable(
  "revenue_connections",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    provider: text("provider").$type<RevenueProvider>().notNull(),
    credential: text("credential").notNull(),
    /** The platform's own account the credential reaches: a Polar organization, a Teachable school. */
    accountId: text("account_id").notNull(),
    accountName: text("account_name").notNull(),
    /** Polar's `sandbox` or `production`; null for platforms with one environment. */
    environment: text("environment"),
    webhookEndpointId: text("webhook_endpoint_id"),
    webhookSecret: text("webhook_secret"),
    /** Teachable: transactions created after this have yet to be read. */
    cursor: timestamp("cursor", { withTimezone: true }),
    /** The minute job takes a polled connection up again from then. */
    syncAfter: timestamp("sync_after", { withTimezone: true }).notNull().defaultNow(),
    connectedBy: text("connected_by").notNull(),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
    lastOrderAt: timestamp("last_order_at", { withTimezone: true }),
    /** The platform refused the credential: orders stop until it is connected again. */
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastError: text("last_error"),
  },
  (table) => [
    uniqueIndex("revenue_connections_site_provider_idx").on(table.siteId, table.provider),
    index("revenue_connections_sync_idx").on(table.provider, table.syncAfter),
    siteScopeFk([table.scope, table.siteId], "revenue_connections_site_fk"),
  ],
);

/**
 * The visitor behind a platform customer, from the first order whose checkout carried one. A later
 * order of the same customer that carries none (a subscription renewal never passes a checkout)
 * is sent as that visitor, so it adds to the same person. Kept across reconnects.
 */
export const revenueCustomers = pgTable(
  "revenue_customers",
  {
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    /** `polar:<customer id>`, `teachable:<user id>`. */
    customerKey: text("customer_key").notNull(),
    anonId: text("anon_id").notNull(),
    firstOrderAt: timestamp("first_order_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.siteId, table.customerKey] }), siteScopeFk([table.scope, table.siteId], "revenue_customers_site_fk")],
);
