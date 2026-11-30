CREATE TABLE "visitor_exclusions" (
	"scope" text NOT NULL,
	"site_id" text NOT NULL,
	"person_id" text NOT NULL,
	"user_id" text,
	"anonymous_id" text,
	"country" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"excluded_by" text NOT NULL,
	"excluded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visitor_exclusions_scope_site_id_person_id_pk" PRIMARY KEY("scope","site_id","person_id")
);
--> statement-breakpoint
ALTER TABLE "visitor_exclusions" ADD CONSTRAINT "visitor_exclusions_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;