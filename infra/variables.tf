variable "environment" {
  description = "staging or production; one workspace per environment"
  type        = string
  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "environment is staging or production"
  }
}

variable "aws_region" {
  description = "D33: Singapore, beside Neon ap-southeast-1"
  type        = string
  default     = "ap-southeast-1"
}

variable "availability_zone" {
  type    = string
  default = "ap-southeast-1a"
}

variable "clickhouse_bundle" {
  description = "D34: General Purpose 4 vCPU / 16 GB"
  type        = string
  default     = "xlarge_3_0"
}

variable "clickhouse_query_memory_bytes" {
  description = "Memory one dashboard query may use; about a third of the bundle's RAM"
  type        = number
  default     = 4000000000
}

variable "clickhouse_query_threads" {
  description = "Threads one dashboard query may use; the bundle's dedicated cores (2 on medium_3_0, 4 on c_xlarge_1_0 measured 14-24% faster than 2)"
  type        = number
  default     = 2
}

variable "neon_org_id" {
  description = "The Neon organization that owns the project (Settings > General in the Neon console)"
  type        = string
}

variable "neon_history_retention_seconds" {
  description = "How far back Postgres can be restored; Neon's free plan allows 6 hours"
  type        = number
  default     = 604800
}

variable "clickhouse_disk_gb" {
  description = "The separate data disk; the instance can be replaced without losing data"
  type        = number
  default     = 256
}

variable "clickhouse_version" {
  description = "Pinned server version installed by cloud-init (the prototype ran 26.8 LTS)"
  type        = string
  default     = "26.8.7.19"
}

variable "admin_cidrs" {
  description = "Addresses allowed to SSH to the ClickHouse host"
  type        = list(string)
}

variable "ssh_public_key" {
  description = "Public key installed for the ubuntu user"
  type        = string
}

variable "cloudflare_account_id" {
  type = string
}

variable "zone_name" {
  description = "The Cloudflare zone, e.g. gettallyo.com"
  type        = string
}
