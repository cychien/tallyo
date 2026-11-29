CREATE TABLE "link_domains" (
	"site_id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"hostname" text NOT NULL,
	"provider_id" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"problem" text,
	"ownership_name" text,
	"ownership_value" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"activated_at" timestamp with time zone,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "link_domains" ADD CONSTRAINT "link_domains_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "link_domains_hostname_idx" ON "link_domains" USING btree ("hostname");--> statement-breakpoint
CREATE INDEX "link_domains_scope_idx" ON "link_domains" USING btree ("scope");