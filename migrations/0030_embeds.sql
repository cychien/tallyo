CREATE TABLE "embeds" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"site_id" text NOT NULL,
	"kind" text NOT NULL,
	"options" jsonb NOT NULL,
	"spec_key" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "share_links" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"site_id" text NOT NULL,
	"kind" text NOT NULL,
	"options" jsonb NOT NULL,
	"image" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "embed_accent" text;--> statement-breakpoint
ALTER TABLE "embeds" ADD CONSTRAINT "embeds_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "embeds_spec_idx" ON "embeds" USING btree ("scope","site_id","spec_key");--> statement-breakpoint
CREATE INDEX "share_links_site_idx" ON "share_links" USING btree ("scope","site_id");