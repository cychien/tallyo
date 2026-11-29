ALTER TABLE "link_domains" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
-- Domains already active when ownership records became required keep serving: only Tallyo's own go.gettallyo.com was.
UPDATE "link_domains" SET "verified_at" = "activated_at" WHERE "activated_at" IS NOT NULL;
