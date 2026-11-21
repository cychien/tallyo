CREATE TABLE "experiments" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"site_id" text NOT NULL,
	"goal" text NOT NULL,
	"hypothesis" text,
	"spec" jsonb NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "experiments_site_idx" ON "experiments" USING btree ("scope","site_id");