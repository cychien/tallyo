-- A UTM URL saved twice before this keeps its latest copy; the others are archived, never deleted.
UPDATE "links" SET "archived_at" = now()
WHERE "id" IN (
  SELECT "id" FROM (
    SELECT "id", row_number() OVER (PARTITION BY "site_id", "destination", "utm" ORDER BY "updated_at" DESC) AS "copy"
    FROM "links" WHERE "code" IS NULL AND "archived_at" IS NULL
  ) AS "saved" WHERE "copy" > 1
);--> statement-breakpoint
CREATE UNIQUE INDEX "links_saved_url_idx" ON "links" USING btree ("site_id","destination","utm") WHERE "links"."code" IS NULL AND "links"."archived_at" IS NULL;
