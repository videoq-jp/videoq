# Email Worker for the support address (apps/support-mail,
# docs/operations/support-mail.md). Created here without code; versions are
# released by .github/scripts/terraform-cloudflare-release.cjs.

locals {
  # The Workflow can only be created after the first version, which exports
  # SupportTriageWorkflow, is deployed. Enable it in the follow-up change.
  support_mail_workflow_enabled = false
}

resource "cloudflare_worker" "videoq_support_mail" {
  lifecycle { prevent_destroy = true }
  account_id = "12daec56fdba43f677f2766ee26a5a39"
  logpush    = false
  name       = "videoq-support-mail"
  # Logs carry reason codes only; the Worker never logs mail bodies or addresses.
  observability = {
    enabled            = true
    head_sampling_rate = 1
    logs = {
      enabled            = true
      head_sampling_rate = 1
      invocation_logs    = true
      persist            = true
    }
    traces = {
      enabled            = false
      head_sampling_rate = 1
      persist            = true
      propagation_policy = "authenticated"
    }
  }
  subdomain = {
    enabled          = false
    previews_enabled = false
  }
  tags           = []
  tail_consumers = []
}

resource "cloudflare_workflow" "support_mail_triage" {
  count         = local.support_mail_workflow_enabled ? 1 : 0
  account_id    = "12daec56fdba43f677f2766ee26a5a39"
  class_name    = "SupportTriageWorkflow"
  script_name   = cloudflare_worker.videoq_support_mail.name
  workflow_name = "videoq-support-mail-triage"
}

output "support_mail_worker_id" {
  description = "Worker ID for infra/cloudflare-releases/support-mail (added after the first apply)."
  value       = cloudflare_worker.videoq_support_mail.id
}
