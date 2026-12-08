locals {
  name     = "tallyo-${var.environment}"
  suffix   = var.environment == "production" ? "" : "-${var.environment}"
  ch_host  = "ch${local.suffix}.${var.zone_name}"
  ch_roles = ["pipeline", "analytics", "control"]
}

data "cloudflare_zone" "zone" {
  filter = { name = var.zone_name }
}

data "cloudflare_ip_ranges" "cloudflare" {}

# Staging shares the zone, so production alone owns its settings.
resource "cloudflare_zone_setting" "always_use_https" {
  count      = var.environment == "production" ? 1 : 0
  zone_id    = data.cloudflare_zone.zone.zone_id
  setting_id = "always_use_https"
  value      = "on"
}

# --- Generated secrets: the ClickHouse host and the Workers need the same values ---

resource "random_password" "clickhouse_owner" {
  length  = 40
  special = false
}

resource "random_password" "clickhouse_role" {
  for_each = toset(local.ch_roles)
  length   = 40
  special  = false
}

resource "random_password" "jobs_secret" {
  length  = 48
  special = false
}

# --- ClickHouse on Lightsail Singapore (D33, D34) ---

resource "tls_private_key" "clickhouse_origin" {
  algorithm = "RSA"
  rsa_bits  = 2048
}

resource "tls_cert_request" "clickhouse_origin" {
  private_key_pem = tls_private_key.clickhouse_origin.private_key_pem
  subject {
    common_name = local.ch_host
  }
}

# Workers reach ClickHouse through Cloudflare's proxy on 8443; the origin presents this
# Origin CA certificate and accepts only Cloudflare's addresses.
resource "cloudflare_origin_ca_certificate" "clickhouse" {
  csr                = tls_cert_request.clickhouse_origin.cert_request_pem
  hostnames          = [local.ch_host]
  request_type       = "origin-rsa"
  requested_validity = 5475
}

resource "aws_lightsail_key_pair" "admin" {
  name       = "${local.name}-admin"
  public_key = var.ssh_public_key
}

resource "aws_lightsail_instance" "clickhouse" {
  name              = "${local.name}-clickhouse"
  availability_zone = var.availability_zone
  blueprint_id      = "ubuntu_24_04"
  bundle_id         = var.clickhouse_bundle
  key_pair_name     = aws_lightsail_key_pair.admin.name
  user_data = templatefile("${path.module}/clickhouse/cloud-init.sh", {
    clickhouse_version    = var.clickhouse_version
    owner_password_sha256 = sha256(random_password.clickhouse_owner.result)
    origin_cert           = cloudflare_origin_ca_certificate.clickhouse.certificate
    origin_key            = tls_private_key.clickhouse_origin.private_key_pem
    config_xml            = file("${path.module}/clickhouse/config.xml")
  })

  add_on {
    type          = "AutoSnapshot"
    snapshot_time = "18:00"
    status        = "Enabled"
  }

  # Config changes go through clickhouse/apply-config.sh, never by replacing the instance.
  lifecycle {
    ignore_changes = [user_data]
  }
}

resource "aws_lightsail_disk" "clickhouse_data" {
  name              = "${local.name}-clickhouse-data"
  size_in_gb        = var.clickhouse_disk_gb
  availability_zone = var.availability_zone
}

resource "aws_lightsail_disk_attachment" "clickhouse_data" {
  disk_name     = aws_lightsail_disk.clickhouse_data.name
  instance_name = aws_lightsail_instance.clickhouse.name
  disk_path     = "/dev/xvdf"

  # A new instance (another bundle) keeps the name, so only its ARN says to attach again.
  lifecycle {
    replace_triggered_by = [aws_lightsail_instance.clickhouse.arn]
  }
}

resource "aws_lightsail_static_ip" "clickhouse" {
  name = "${local.name}-clickhouse-ip"
}

resource "aws_lightsail_static_ip_attachment" "clickhouse" {
  static_ip_name = aws_lightsail_static_ip.clickhouse.name
  instance_name  = aws_lightsail_instance.clickhouse.name

  lifecycle {
    replace_triggered_by = [aws_lightsail_instance.clickhouse.arn]
  }
}

resource "aws_lightsail_instance_public_ports" "clickhouse" {
  instance_name = aws_lightsail_instance.clickhouse.name

  port_info {
    protocol  = "tcp"
    from_port = 22
    to_port   = 22
    cidrs     = var.admin_cidrs
  }

  port_info {
    protocol   = "tcp"
    from_port  = 8443
    to_port    = 8443
    cidrs      = data.cloudflare_ip_ranges.cloudflare.ipv4_cidrs
    ipv6_cidrs = data.cloudflare_ip_ranges.cloudflare.ipv6_cidrs
  }

  lifecycle {
    replace_triggered_by = [aws_lightsail_instance.clickhouse.arn]
  }
}

# Proxied, so Workers in every colo reach the box over Cloudflare's network to Singapore.
resource "cloudflare_dns_record" "clickhouse" {
  zone_id = data.cloudflare_zone.zone.zone_id
  name    = local.ch_host
  type    = "A"
  content = aws_lightsail_static_ip.clickhouse.ip_address
  proxied = true
  ttl     = 1
}

# --- Shared Cloudflare resources (spec 9): exist before either Worker deploys ---

resource "cloudflare_queue" "events" {
  account_id = var.cloudflare_account_id
  queue_name = "tallyo-events${local.suffix}"
}

resource "cloudflare_queue" "events_parked" {
  account_id = var.cloudflare_account_id
  queue_name = "tallyo-events-parked${local.suffix}"
}

# Tracking-link clicks from tallyo-link, consumed by the pipeline apart from the events.
resource "cloudflare_queue" "clicks" {
  account_id = var.cloudflare_account_id
  queue_name = "tallyo-clicks${local.suffix}"
}

resource "cloudflare_workers_kv_namespace" "edge_config" {
  account_id = var.cloudflare_account_id
  title      = "tallyo-edge-config${local.suffix}"
}

# --- Tallyo's monthly spend for other projects to read (workers/costs): production only ---

resource "cloudflare_workers_kv_namespace" "costs" {
  count      = var.environment == "production" ? 1 : 0
  account_id = var.cloudflare_account_id
  title      = "tallyo-costs"
}

resource "random_password" "costs_api_key" {
  count   = var.environment == "production" ? 1 : 0
  length  = 48
  special = false
}

# --- Sites' own short-link domains: Cloudflare for SaaS custom hostnames on tallyo.link ---
# Production only, like the link Worker. Cloudflare for SaaS must be enabled on the zone first
# (dashboard: tallyo.link > SSL/TLS > Custom Hostnames); the app creates the hostnames itself.

data "cloudflare_zone" "link" {
  count  = var.environment == "production" ? 1 : 0
  filter = { name = "tallyo.link" }
}

# What customers' CNAME and ALIAS records point at; originless, since the link Worker's catch-all route answers.
resource "cloudflare_dns_record" "link_domains_target" {
  count   = var.environment == "production" ? 1 : 0
  zone_id = data.cloudflare_zone.link[0].zone_id
  name    = "cname.tallyo.link"
  type    = "AAAA"
  content = "100::"
  proxied = true
  ttl     = 1
}

resource "cloudflare_custom_hostname_fallback_origin" "link" {
  count   = var.environment == "production" ? 1 : 0
  zone_id = data.cloudflare_zone.link[0].zone_id
  origin  = cloudflare_dns_record.link_domains_target[0].name
}

# Tallyo's own short links (go.gettallyo.com), set on the website's site like any customer's domain.
# DNS only: Cloudflare advises against proxying a hostname that a SaaS zone serves.
resource "cloudflare_dns_record" "own_link_domain" {
  count   = var.environment == "production" ? 1 : 0
  zone_id = data.cloudflare_zone.zone.zone_id
  name    = "go.${var.zone_name}"
  type    = "CNAME"
  content = cloudflare_dns_record.link_domains_target[0].name
  proxied = false
  ttl     = 1
}
