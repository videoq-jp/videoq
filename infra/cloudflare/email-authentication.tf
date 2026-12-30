# DMARC for videoq.jp and its subdomains (no `sp`, so the policy covers them).
#
# Cloudflare Email Sending published `v=DMARC1; p=reject;` when videoq.jp was
# onboarded on 2026-12-30. Email Sending leaves an existing DMARC record alone,
# so Terraform owns this record from here on (the API reports it as a normal,
# editable record). The cf-bounce MX/SPF/DKIM records are read-only records owned
# by Email Sending and are not managed here (see CLOUDFLARE-PROVIDER-GAPS.md).
#
# p=reject holds only while every sender aligns with videoq.jp:
# - Mailgun, noreply@mg.videoq.jp: DKIM d=mg.videoq.jp and SPF on mg.videoq.jp.
#   Gmail reported `dmarc=pass (p=REJECT sp=REJECT)` on 2026-12-30.
# - Cloudflare Email Sending, noreply@videoq.jp: DKIM on cf-bounce._domainkey.
# Nothing else sends as videoq.jp: support@ replies and Moodle do not. Before a
# new service sends as videoq.jp, publish its SPF/DKIM or relax this policy;
# otherwise receivers reject its mail.
#
# Aggregate (rua) reports go to dmarc@videoq.jp, forwarded by the rule below.
# The address is same-domain, so no _report._dmarc authorization is needed.
resource "cloudflare_dns_record" "dmarc" {
  comment                 = null
  content                 = "\"v=DMARC1; p=reject; rua=mailto:dmarc@videoq.jp\""
  data                    = null
  include_shadow_metadata = false
  name                    = "_dmarc.videoq.jp"
  priority                = null
  private_routing         = null
  proxied                 = false
  settings = {
  }
  tags    = []
  ttl     = 1
  type    = "TXT"
  zone_id = "16f30b629ba107705212b367d51e66c1"

  lifecycle {
    prevent_destroy = true
  }
}

import {
  to = cloudflare_dns_record.dmarc
  id = "16f30b629ba107705212b367d51e66c1/33d0922cd442a3962986926c239b694a"
}

# Publishing the address in DNS makes it public, unlike the private aliases in
# var.email_addresses. Reports go to the existing verified destination.
resource "cloudflare_email_routing_rule" "dmarc_reports" {
  actions = [
    {
      type  = "forward"
      value = [var.email_addresses[5]]
    },
  ]
  enabled = true
  matchers = [
    {
      field = "to"
      type  = "literal"
      value = "dmarc@videoq.jp"
    },
  ]
  name     = "DMARC aggregate reports"
  priority = 0
  zone_id  = "16f30b629ba107705212b367d51e66c1"
}
