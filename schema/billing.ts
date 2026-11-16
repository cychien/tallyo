import {
  bigint,
  boolean,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

import type { BillingCurrency, BillingStatus, LockNotice, PlanId, StopReason } from "../billing/index.js";
import { orgScopeFk } from "./orgs.js";

/**
 * One row per org: the billing state the app decides from (D2-D5). Owned by `billing/`; nothing
 * else writes it. Subscription fields mirror Polar and only move forward in `subscriptionVersion`
 * (Polar's modified_at), so out-of-order webhooks cannot roll the state back.
 */
export const billingAccounts = pgTable(
  "billing_accounts",
  {
    scope: text("scope").primaryKey(),
    status: text("status").$type<BillingStatus>().notNull(),
    planId: text("plan_id").$type<PlanId>().notNull(),
    /**
     * What the org pays in: chosen by its creator's country when the trial opens (plans.ts `currencyOf`), then whatever its
     * Polar subscription charges. The default is for accounts older than the column, and for the ones code older than it
     * opens while a deploy rolls out: all of them were quoted NT$.
     */
    currency: text("currency").$type<BillingCurrency>().notNull().default("TWD"),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
    polarCustomerId: text("polar_customer_id"),
    polarSubscriptionId: text("polar_subscription_id"),
    periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
    periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    subscriptionVersion: bigint("subscription_version", { mode: "number" }).notNull().default(0),
    /** The usage cycle's last verdict; the edge config's `collecting` is derived from it. */
    collecting: boolean("collecting").notNull().default(true),
    stopReason: text("stop_reason").$type<StopReason>(),
    usageEvents: bigint("usage_events", { mode: "number" }).notNull().default(0),
    usageAt: timestamp("usage_at", { withTimezone: true }),
    /** `usageEvents` by site id, sites without events left out. */
    usageBySite: jsonb("usage_by_site").$type<Record<string, number>>().notNull().default({}),
    /** Events received between period_start and the next hour boundary, as last counted once that hour closed. */
    usageHeadEvents: bigint("usage_head_events", { mode: "number" }),
    /** That hour's `site_usage_hourly` total when the head was counted; a different total means late events. */
    usageHeadHourEvents: bigint("usage_head_hour_events", { mode: "number" }),
    /** `usageHeadEvents` by site id; null until the head is counted per site. */
    usageHeadBySite: jsonb("usage_head_by_site").$type<Record<string, number>>(),
    /** The trial end the owners were reminded of before it came; remind once per trial end. */
    trialReminderFor: timestamp("trial_reminder_for", { withTimezone: true }),
    /** Period start for which the owners were told collection stopped; notify once per period. */
    stopNotifiedFor: timestamp("stop_notified_for", { withTimezone: true }),
    /** When a subscription fell behind (past_due) or ended; a trial that ended counts from its end unless this is set. */
    unpaidSince: timestamp("unpaid_since", { withTimezone: true }),
    /** The grace end the owners were last told about, what they were told (state.ts `LockNotice`), and when. */
    lockNoticeFor: timestamp("lock_notice_for", { withTimezone: true }),
    lockNotice: text("lock_notice").$type<LockNotice>(),
    lockNoticeAt: timestamp("lock_notice_at", { withTimezone: true }),
    /** When the org first had more sites or members than its plan allows; null while it fits (billing/seats.ts). */
    overLimitSince: timestamp("over_limit_since", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [orgScopeFk([table.scope], "billing_accounts_scope_fk")],
);

/** Webhook ids already applied; a redelivery is a no-op. */
export const polarWebhookEvents = pgTable("polar_webhook_events", {
  id: text("id").primaryKey(),
  /** The org the event was about, or `system` when it named none. */
  scope: text("scope").notNull(),
  type: text("type").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});
