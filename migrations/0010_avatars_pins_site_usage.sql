CREATE TABLE "org_avatars" (
	"scope" text PRIMARY KEY NOT NULL,
	"image" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_avatars" (
	"site_id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"image" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "billing_accounts" ADD COLUMN "usage_by_site" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "billing_accounts" ADD COLUMN "usage_head_by_site" jsonb;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "pinned" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "org_avatars" ADD CONSTRAINT "org_avatars_scope_fk" FOREIGN KEY ("scope") REFERENCES "public"."orgs"("scope") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_avatars" ADD CONSTRAINT "site_avatars_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;