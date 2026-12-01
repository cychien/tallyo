terraform {
  required_version = ">= 1.10"
  required_providers {
    aws        = { source = "hashicorp/aws", version = "~> 6.0" }
    cloudflare = { source = "cloudflare/cloudflare", version = "~> 5.0" }
    random     = { source = "hashicorp/random", version = "~> 3.6" }
    tls        = { source = "hashicorp/tls", version = "~> 4.0" }
    neon       = { source = "kislerdm/neon", version = "~> 0.9" }
  }
  # State holds generated passwords: the bucket is encrypted, versioned and private (spec 9).
  # `init -backend-config=backend.hcl` supplies bucket, key and region; S3-native locking.
  backend "s3" {
    use_lockfile = true
    encrypt      = true
  }
}

provider "aws" {
  region = var.aws_region
  # The same tags `pnpm cf:tags` puts on Cloudflare resources.
  default_tags {
    tags = { service = "tallyo", environment = var.environment }
  }
}

provider "cloudflare" {}

# NEON_API_KEY from the environment.
provider "neon" {}
