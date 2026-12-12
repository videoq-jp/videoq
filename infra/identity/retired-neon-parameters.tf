# Production Neon is retired (infra/DB_SECURITY.md). These parameters held leaked
# legacy database credentials. SSM keeps every old version until the parameter
# itself is deleted, so the retirement destroys them rather than forgetting them.
# If an address was never imported into this state, the block is a no-op and the
# parameter is deleted manually (infra/DB_SECURITY.md, "Retired Neon parameters").
removed {
  from = aws_ssm_parameter.retained_secret_2 # /videoq/prod/worker-db
  lifecycle { destroy = true }
}

removed {
  from = aws_ssm_parameter.retained_secret_4 # /videoq/security/prod/db-admin
  lifecycle { destroy = true }
}

removed {
  from = aws_ssm_parameter.retained_secret_5 # /videoq/security/prod/db-audit
  lifecycle { destroy = true }
}

removed {
  from = aws_ssm_parameter.retained_secret_6 # /videoq/security/prod/db-demo
  lifecycle { destroy = true }
}

removed {
  from = aws_ssm_parameter.retained_secret_7 # /videoq/security/prod/db-rotation
  lifecycle { destroy = true }
}

removed {
  from = aws_ssm_parameter.retained_secret_8 # /videoq/security/prod/db-smoke
  lifecycle { destroy = true }
}

removed {
  from = aws_ssm_parameter.retained_secret_12 # /videoq/security/prod/db-backup
  lifecycle { destroy = true }
}

removed {
  from = aws_ssm_parameter.retained_secret_13 # /videoq/security/prod/db-migration
  lifecycle { destroy = true }
}

removed {
  from = aws_ssm_parameter.retained_secret_14 # /videoq/security/prod/hyperdrive-credentials
  lifecycle { destroy = true }
}
