# Postgres for the app's control plane (D33): Neon in Singapore, beside the app Worker and its
# account Durable Objects pinned to ap-southeast-1 (parlor.config.ts), and beside ClickHouse.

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

# Account Durable Objects reach Postgres through Hyperdrive, which keeps the origin connections
# warm: an object that wakes after idling skips Neon's TLS and auth handshake. Caching is off, since
# actions read their own writes.
# Created with wrangler on 2026-11-23, before a Cloudflare token was at hand; the next apply adopts it.
import {
  to = cloudflare_hyperdrive_config.app
  id = "${var.cloudflare_account_id}/22ec335b884e421cafeb96075715f366"
}

resource "cloudflare_hyperdrive_config" "app" {
  account_id = var.cloudflare_account_id
  name       = local.name
  origin = {
    scheme   = "postgres"
    host     = neon_project.app.database_host
    port     = 5432
    database = neon_project.app.database_name
    user     = neon_project.app.database_user
    password = neon_project.app.database_password
  }
  caching                 = { disabled = true }
  origin_connection_limit = 60
}

output "hyperdrive_id" {
  description = "HYPERDRIVE_ID for the app Worker's HYPERDRIVE binding"
  value       = cloudflare_hyperdrive_config.app.id
}
