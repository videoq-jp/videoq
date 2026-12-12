# SSM Parameter Store (SecureString)
#
# External service credentials (Neon / Cloudflare R2) are set manually via CLI
# after the initial apply. Terraform manages the parameter shells only;
# the write-only value version is ignored after create so apply never overwrites live secrets.
# Write-only values are not retained in Terraform state.
# Policy: Terraform never holds secret values (docs/operations/terraform-secrets.md).
# Never switch to `value`, `insecure_value` or a data source that reads the value;
# the CI secret guard (.github/scripts/terraform-secret-guard.cjs) rejects such plans.

# Legacy PostgreSQL connection string, kept only outside production.
# Format: {"DATABASE_URL": "postgresql://...?sslmode=require"}
#
# Production retired Neon (infra/DB_SECURITY.md). /videoq/prod/db held leaked
# legacy credentials, and deleting the parameter is the only way to drop its old
# versions, so production plans destroy it. prevent_destroy is intentionally
# absent because it would block that destroy.
resource "aws_ssm_parameter" "db" {
  count = var.env_name == "prod" ? 0 : 1

  name        = "/${local.name_prefix}/${var.env_name}/db"
  description = "Neon PostgreSQL DATABASE_URL (pooler endpoint)"
  type        = "SecureString"
  value_wo    = jsonencode({ DATABASE_URL = "REPLACE_ME" })

  value_wo_version = 0

  lifecycle {
    ignore_changes = [value_wo_version]
  }
}

moved {
  from = aws_ssm_parameter.db
  to   = aws_ssm_parameter.db[0]
}

# App secrets + R2 credentials for the SQS Lambda worker.
#
# Expected JSON keys (set via CLI / Console — not Terraform-managed values):
#
#   (SECRET_KEY and AUTH_JWT_SECRET are retired; do not store them here.)
#   WHISPER_BACKEND           # "workers-ai" in production; explicit provider elsewhere
#   USER_SECRET_ENCRYPTION_KEY
#   USER_SECRET_ENCRYPTION_KEY_PREVIOUS  # optional, only during rotation
#                             # (docs/operations/user-secret-key-rotation.md)
#   R2_ACCESS_KEY_ID          # Cloudflare R2 S3 API token (NOT Lambda role keys)
#   R2_SECRET_ACCESS_KEY
#   R2_BUCKET_NAME            # e.g. videoq-media-prod
#   R2_S3_ENDPOINT            # https://<accountid>.r2.cloudflarestorage.com
#   R2_S3_REGION              # usually "auto"
#
# Do NOT store R2 credentials as AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY.
# Lambda injects those names for the execution role; colliding names are skipped
# or break AWS API calls (SQS / SSM).
resource "aws_ssm_parameter" "app" {
  name        = "/${local.name_prefix}/${var.env_name}/app"
  description = "App secrets + R2 credentials (use R2_* key names, never AWS_ACCESS_KEY_ID)"
  type        = "SecureString"
  value_wo = jsonencode({
    USER_SECRET_ENCRYPTION_KEY = "REPLACE_ME"
    R2_ACCESS_KEY_ID           = "REPLACE_ME"
    R2_SECRET_ACCESS_KEY       = "REPLACE_ME"
    R2_BUCKET_NAME             = "REPLACE_ME"
    R2_S3_ENDPOINT             = "REPLACE_ME"
    R2_S3_REGION               = "auto"
  })

  value_wo_version = 0

  lifecycle {
    ignore_changes  = [value_wo_version]
    prevent_destroy = true
  }
}
