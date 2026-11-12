CREATE TABLE "link_owners" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"site_id" text NOT NULL,
	"name" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "links" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"site_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"destination" text NOT NULL,
	"owner_id" text,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"utm" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"blocked_at" timestamp with time zone,
	"blocked_reason" text,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "site_link_codes" (
	"code" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"site_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"retired_at" timestamp with time zone,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "link_owners" ADD CONSTRAINT "link_owners_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "links" ADD CONSTRAINT "links_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "links" ADD CONSTRAINT "links_owner_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."link_owners"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_link_codes" ADD CONSTRAINT "site_link_codes_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "link_owners_name_idx" ON "link_owners" USING btree ("site_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "links_code_idx" ON "links" USING btree ("site_id","code");--> statement-breakpoint
CREATE INDEX "links_site_idx" ON "links" USING btree ("scope","site_id");--> statement-breakpoint
CREATE UNIQUE INDEX "site_link_codes_current_idx" ON "site_link_codes" USING btree ("site_id") WHERE "site_link_codes"."retired_at" IS NULL;