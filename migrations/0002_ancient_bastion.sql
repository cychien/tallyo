CREATE TABLE "api_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"display_prefix" text NOT NULL,
	"secret_hash" text NOT NULL,
	"unattended" boolean DEFAULT false NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "billing_accounts" (
	"scope" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"plan_id" text NOT NULL,
	"trial_ends_at" timestamp with time zone,
	"polar_customer_id" text,
	"polar_subscription_id" text,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"cancel_at_period_end" boolean DEFAULT false NOT NULL,
	"subscription_version" bigint DEFAULT 0 NOT NULL,
	"collecting" boolean DEFAULT true NOT NULL,
	"stop_reason" text,
	"usage_events" bigint DEFAULT 0 NOT NULL,
	"usage_at" timestamp with time zone,
	"stop_notified_for" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "polar_webhook_events" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"type" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "edge_publications" (
	"site_id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"fingerprint" text NOT NULL,
	"published_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"scope" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_scope_user_id_pk" PRIMARY KEY("scope","user_id")
);
--> statement-breakpoint
CREATE TABLE "orgs" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"name" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orgs_scope_unique" UNIQUE("scope")
);
--> statement-breakpoint
CREATE TABLE "dashboards" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"site_id" text NOT NULL,
	"name" text NOT NULL,
	"range" jsonb NOT NULL,
	"widgets" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"site_id" text NOT NULL,
	"name" text NOT NULL,
	"definition" jsonb NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"site_id" text NOT NULL,
	"name" text NOT NULL,
	"matcher" jsonb NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sites" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"ch_id" serial NOT NULL,
	"public_key" text NOT NULL,
	"name" text NOT NULL,
	"domain" text NOT NULL,
	"timezone" text NOT NULL,
	"currency" text NOT NULL,
	"excluded_ips" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"excluded_hostnames" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"pinned_goal_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ingest_secret_hashes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "sites_ch_id_unique" UNIQUE("ch_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "api_keys_secret_idx" ON "api_keys" USING btree ("secret_hash");--> statement-breakpoint
CREATE INDEX "api_keys_scope_idx" ON "api_keys" USING btree ("scope");--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_token_idx" ON "invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "invitations_scope_idx" ON "invitations" USING btree ("scope");--> statement-breakpoint
CREATE INDEX "memberships_user_idx" ON "memberships" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "dashboards_site_idx" ON "dashboards" USING btree ("scope","site_id");--> statement-breakpoint
CREATE INDEX "reports_site_idx" ON "reports" USING btree ("scope","site_id");--> statement-breakpoint
CREATE INDEX "goals_site_idx" ON "goals" USING btree ("scope","site_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sites_public_key_idx" ON "sites" USING btree ("public_key");--> statement-breakpoint
CREATE INDEX "sites_scope_idx" ON "sites" USING btree ("scope");