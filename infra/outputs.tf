output "clickhouse_url" {
  value = "https://${local.ch_host}:8443"
}

output "clickhouse_query_memory_bytes" {
  value = var.clickhouse_query_memory_bytes
}

output "clickhouse_query_threads" {
  value = var.clickhouse_query_threads
}

output "clickhouse_ip" {
  value = aws_lightsail_static_ip.clickhouse.ip_address
}

output "edge_config_kv_id" {
  description = "Committed into both deployables' wrangler configs (spec 9's one hand-off)"
  value       = cloudflare_workers_kv_namespace.edge_config.id
}

output "queues" {
  value = { live = cloudflare_queue.events.queue_name, parked = cloudflare_queue.events_parked.queue_name }
}

output "clickhouse_owner_password" {
  value     = random_password.clickhouse_owner.result
  sensitive = true
}

output "clickhouse_role_passwords" {
  value     = { for role, password in random_password.clickhouse_role : role => password.result }
  sensitive = true
}

output "jobs_secret" {
  value     = random_password.jobs_secret.result
  sensitive = true
}

output "link_zone_id" {
  description = "tallyo.link's zone, where the app creates sites' own short-link domains (LINK_ZONE_ID); null outside production"
  value       = var.environment == "production" ? data.cloudflare_zone.link[0].zone_id : null
}

output "costs_kv_id" {
  description = "Written into workers/costs/wrangler.jsonc by deploy.sh; null outside production"
  value       = var.environment == "production" ? cloudflare_workers_kv_namespace.costs[0].id : null
}

output "costs_api_key" {
  description = "The bearer key other projects send to the costs Worker; null outside production"
  value       = var.environment == "production" ? random_password.costs_api_key[0].result : null
  sensitive   = true
}
