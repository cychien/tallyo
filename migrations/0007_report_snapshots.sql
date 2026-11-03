CREATE TABLE "report_snapshots" (
	"scope" text NOT NULL,
	"site_id" text NOT NULL,
	"key" text NOT NULL,
	"result" json NOT NULL,
	"computed_at" timestamp with time zone NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"refresh_started_at" timestamp with time zone,
	"refresh_failed_at" timestamp with time zone,
	CONSTRAINT "report_snapshots_scope_site_id_key_pk" PRIMARY KEY("scope","site_id","key")
);
--> statement-breakpoint
ALTER TABLE "report_snapshots" ADD CONSTRAINT "report_snapshots_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_snapshots_computed_at_idx" ON "report_snapshots" USING btree ("computed_at");