ALTER TABLE "billing_accounts" ADD COLUMN "unpaid_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "billing_accounts" ADD COLUMN "lock_notice_for" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "billing_accounts" ADD COLUMN "lock_notice" text;--> statement-breakpoint
-- Orgs already unpaid when the lock ships get the whole grace period from now, not from their trial's or subscription's end.
UPDATE "billing_accounts" SET "unpaid_since" = now() WHERE "status" IN ('past_due', 'canceled') OR ("status" = 'trialing' AND "trial_ends_at" <= now());
