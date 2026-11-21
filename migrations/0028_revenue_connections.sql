CREATE TABLE "revenue_connections" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"site_id" text NOT NULL,
	"provider" text NOT NULL,
	"credential" text NOT NULL,
	"account_id" text NOT NULL,
	"account_name" text NOT NULL,
	"environment" text,
	"webhook_endpoint_id" text,
	"webhook_secret" text,
	"cursor" timestamp with time zone,
	"sync_after" timestamp with time zone DEFAULT now() NOT NULL,
	"connected_by" text NOT NULL,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_order_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"last_error" text
);
--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "revenue_ingest_hash" text;--> statement-breakpoint
ALTER TABLE "revenue_connections" ADD CONSTRAINT "revenue_connections_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "revenue_connections_site_provider_idx" ON "revenue_connections" USING btree ("site_id","provider");--> statement-breakpoint
CREATE INDEX "revenue_connections_sync_idx" ON "revenue_connections" USING btree ("provider","sync_after");