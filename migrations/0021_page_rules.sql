ALTER TABLE "sites" ADD COLUMN "tracked_paths" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "excluded_paths" jsonb DEFAULT '[]'::jsonb NOT NULL;