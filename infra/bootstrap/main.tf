# Retired AWS state bucket root; active state is stored in Cloudflare R2.
terraform {
  required_version = ">= 1.15.1, < 2.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.67"
    }
  }

  backend "s3" {
    bucket                      = "videoq-terraform-state-prod"
    key                         = "videoq/bootstrap/terraform.tfstate"
    region                      = "auto"
    profile                     = "videoq-r2-state"
    endpoints                   = { s3 = "https://12daec56fdba43f677f2766ee26a5a39.r2.cloudflarestorage.com" }
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
    use_path_style              = true
    use_lockfile                = true
  }
}

provider "aws" {
  region = var.aws_region
}

# The legacy AWS S3 state bucket (videoq-terraform-state-<account id>) held
# leaked secret values in old state versions. It was emptied and deleted on
# 2026-12-12 (#1973). Active state lives in Cloudflare R2. Forget the resources
# without destroying anything else; never recreate the bucket.
removed {
  from = aws_s3_bucket_public_access_block.state
  lifecycle { destroy = false }
}

removed {
  from = aws_s3_bucket_server_side_encryption_configuration.state
  lifecycle { destroy = false }
}

removed {
  from = aws_s3_bucket_versioning.state
  lifecycle { destroy = false }
}

removed {
  from = aws_s3_bucket.state
  lifecycle { destroy = false }
}
