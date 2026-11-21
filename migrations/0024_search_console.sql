CREATE TABLE "search_console_connections" (
	"site_id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"google_email" text NOT NULL,
	"refresh_token" text NOT NULL,
	"property" text,
	"connected_by" text NOT NULL,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"synced_from" date,
	"synced_to" date,
	"refreshed_at" timestamp with time zone,
	"sync_after" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text
);
--> statement-breakpoint
ALTER TABLE "search_console_connections" ADD CONSTRAINT "search_console_connections_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;