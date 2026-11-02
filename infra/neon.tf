# Postgres for the app's control plane (D33): Neon in Singapore, beside the Durable Object Parlor
# places by the database host's region and beside ClickHouse.

resource "neon_project" "app" {
  name                      = local.name
  org_id                    = var.neon_org_id
  region_id                 = "aws-ap-southeast-1"
  pg_version                = 17
  history_retention_seconds = var.neon_history_retention_seconds

  branch {
    name          = "main"
    database_name = "tallyo"
    role_name     = "tallyo_app"
  }
}

output "database_url" {
  description = "Pooled connection for DATABASE_URL"
  value       = neon_project.app.connection_uri_pooler
  sensitive   = true
}

output "database_direct_url" {
  description = "Direct connection for DATABASE_DIRECT_URL (LISTEN and migrations)"
  value       = neon_project.app.connection_uri
  sensitive   = true
}
