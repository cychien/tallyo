ALTER TABLE "billing_accounts" ADD COLUMN "over_limit_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "archived_at" timestamp with time zone;