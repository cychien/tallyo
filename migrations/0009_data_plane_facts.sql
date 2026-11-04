ALTER TABLE "edge_publications" ADD COLUMN "retention_days" integer DEFAULT 395 NOT NULL;--> statement-breakpoint
ALTER TABLE "edge_publications" ADD COLUMN "first_event_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "edge_publications" ADD COLUMN "rollup_gen" integer;--> statement-breakpoint
ALTER TABLE "edge_publications" ADD COLUMN "rollup_build" bigint;