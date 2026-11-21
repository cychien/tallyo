-- 對象 become tags: each link takes its owner's name as a tag, in place of any tag spelled the same in another case.
UPDATE "links"
SET "tags" = (
  SELECT coalesce(jsonb_agg("tag" ORDER BY "position"), '[]'::jsonb)
  FROM jsonb_array_elements_text("links"."tags") WITH ORDINALITY AS "existing"("tag", "position")
  WHERE lower("tag") <> lower("link_owners"."name")
) || jsonb_build_array("link_owners"."name")
FROM "link_owners"
WHERE "links"."owner_id" = "link_owners"."id";--> statement-breakpoint
-- Saved reports and experiments that name an owner by id name its tag instead.
DO $$
DECLARE "owner" record;
BEGIN
  FOR "owner" IN SELECT "id", "name" FROM "link_owners" LOOP
    UPDATE "reports"
    SET "definition" = replace("definition"::text, to_jsonb("owner"."id")::text, to_jsonb("owner"."name")::text)::jsonb,
        "charts" = replace("charts"::text, to_jsonb("owner"."id")::text, to_jsonb("owner"."name")::text)::jsonb
    WHERE "definition"::text LIKE '%' || "owner"."id" || '%' OR "charts"::text LIKE '%' || "owner"."id" || '%';
    UPDATE "experiments"
    SET "spec" = replace("spec"::text, to_jsonb("owner"."id")::text, to_jsonb("owner"."name")::text)::jsonb
    WHERE "spec"::text LIKE '%' || "owner"."id" || '%';
  END LOOP;
END $$;--> statement-breakpoint
-- A funnel cannot break down by tag, so one broken down by owner breaks down by link; everything else by owner goes by tag.
UPDATE "reports"
SET "definition" = replace(replace("definition"::text, '"breakdown": "link_owner"', '"breakdown": "link"'), '"link_owner"', '"link_tag"')::jsonb,
    "charts" = replace(replace("charts"::text, '"breakdown": "link_owner"', '"breakdown": "link"'), '"link_owner"', '"link_tag"')::jsonb
WHERE "definition"::text LIKE '%"link_owner"%' OR "charts"::text LIKE '%"link_owner"%';--> statement-breakpoint
UPDATE "experiments" SET "spec" = replace("spec"::text, '"link_owner"', '"link_tag"')::jsonb WHERE "spec"::text LIKE '%"link_owner"%';--> statement-breakpoint
ALTER TABLE "links" DROP CONSTRAINT "links_owner_fk";--> statement-breakpoint
ALTER TABLE "links" DROP COLUMN "owner_id";--> statement-breakpoint
ALTER TABLE "link_owners" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "link_owners";--> statement-breakpoint
ALTER TABLE "links" ALTER COLUMN "code" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "links" ALTER COLUMN "name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "links" ADD CONSTRAINT "links_short_named" CHECK (("links"."code" IS NULL) = ("links"."name" IS NULL));
