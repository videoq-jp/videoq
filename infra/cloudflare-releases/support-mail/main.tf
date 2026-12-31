terraform {
  required_version = ">= 1.15.1, < 2.0"
  backend "s3" {
    bucket                      = "videoq-terraform-state-prod"
    key                         = "videoq/prod/workers/support-mail.tfstate"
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
  required_providers { cloudflare = { source = "cloudflare/cloudflare", version = "~> 5.29.0" } }
}
provider "cloudflare" {}

variable "release" {
  type = any
}

# Created by infra/cloudflare/support-mail.tf (output support_mail_worker_id).
# The first release starts from an empty state; see FIRST_RELEASE_WORKERS in
# .github/scripts/terraform-cloudflare-release.cjs.
module "release" {
  source      = "../../modules/cloudflare-release"
  account_id  = "12daec56fdba43f677f2766ee26a5a39"
  worker_id   = "e788dfb3454341e496310093847ff180"
  script_name = "videoq-support-mail"
  release     = var.release
}
