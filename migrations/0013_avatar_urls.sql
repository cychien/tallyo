CREATE TABLE "user_avatars" (
	"user_id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"image" text NOT NULL,
	"hash" text GENERATED ALWAYS AS (md5(image)) STORED NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "org_avatars" ADD COLUMN "hash" text GENERATED ALWAYS AS (md5(image)) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "site_avatars" ADD COLUMN "hash" text GENERATED ALWAYS AS (md5(image)) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "user_avatars" ADD CONSTRAINT "user_avatars_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- A person's uploaded image moves out of Better Auth's row, which every signed-in request reads.
INSERT INTO "user_avatars" ("user_id", "scope", "image") SELECT "id", 'user:' || "id", "image" FROM "user" WHERE "image" LIKE 'data:image/%';--> statement-breakpoint
UPDATE "user" SET "image" = NULL WHERE "image" LIKE 'data:image/%';
