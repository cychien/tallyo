CREATE TABLE "revenue_customers" (
	"scope" text NOT NULL,
	"site_id" text NOT NULL,
	"customer_key" text NOT NULL,
	"anon_id" text NOT NULL,
	"first_order_at" timestamp with time zone NOT NULL,
	CONSTRAINT "revenue_customers_site_id_customer_key_pk" PRIMARY KEY("site_id","customer_key")
);
--> statement-breakpoint
ALTER TABLE "revenue_customers" ADD CONSTRAINT "revenue_customers_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;