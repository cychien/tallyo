ALTER TABLE "billing_accounts" ADD COLUMN "usage_head_events" bigint;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_scope_fk" FOREIGN KEY ("scope") REFERENCES "public"."orgs"("scope") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_accounts" ADD CONSTRAINT "billing_accounts_scope_fk" FOREIGN KEY ("scope") REFERENCES "public"."orgs"("scope") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edge_publications" ADD CONSTRAINT "edge_publications_scope_fk" FOREIGN KEY ("scope") REFERENCES "public"."orgs"("scope") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_scope_fk" FOREIGN KEY ("scope") REFERENCES "public"."orgs"("scope") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_scope_fk" FOREIGN KEY ("scope") REFERENCES "public"."orgs"("scope") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_scope_id_key" UNIQUE("scope","id");--> statement-breakpoint
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_site_fk" FOREIGN KEY ("scope","site_id") REFERENCES "public"."sites"("scope","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_scope_fk" FOREIGN KEY ("scope") REFERENCES "public"."orgs"("scope") ON DELETE cascade ON UPDATE no action;
