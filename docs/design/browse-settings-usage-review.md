# SPA settings usage migration review

Source:2fd73606 (product035ffdf1), 2026-12-05. This is source correspondence, not production/account-boundary acceptance.

| Previous HomeDashboardLayout usage item | Current SettingsUsage | Correspondence |
| --- | --- | --- |
| used_storage_bytes / storage_limit_bytes | Storage | Both divide by1024^3; one decimal below10GiB, zero decimals at/above10GiB |
| used_upload_bytes / monthly_upload_limit_bytes | Monthly upload | Same conversion and null-limit unlimited handling |
| used_processing_seconds / processing_limit_seconds | Transcription minutes | Both ceil(seconds/60); null usage becomes0 and null limit is unlimited |
| used_ai_answers / ai_answers_limit | AI answers | Same count and null-limit unlimited handling; number vs rendered string is not a unit change |

Both reuse DashboardUsage; current SettingsUsage preserves over-quota notice and separates the four usage counters from account-wide statistics. Current statistics use videos.statusCounts and courses.list(limit1). Course count comes from meta.total rather than the single loaded row; processing combines pending, processing, indexing and uploading. These requests do not pass video-list search/status/tag filters.

videos.statusCounts and courses.list use protectedProcedure. API adapters pass authenticated userId into video statistics and listCourses. This source trace supports intended ownership, but does not replace cross-user runtime acceptance or the current API CI result.

SettingsPage retains the usage/account anchors and feature-conditioned billing/YouTube/integrations sections. SettingsUsage displays progress while pending, a translated failure and explicit retry on statistics/course-query failure, and avoids presenting missing counts as zero. The retry remains focusable with aria-disabled/reason and guards duplicate activation. On success it requests focus only when the user stayed on retry/body. Existing full frontend regression includes SettingsUsage tests for four counters, full counts without videos.list, failure, retry and focus departure; see browse-verification-status.md for exact source/counts.

Next evidence: normal SPA held/failed/retry queries, both locales and widths, anchors and native focus geometry. Source inspection alone does not prove scroll/momentum behavior, stale-account data safety, physical readers/touch/IME, native zoom or production persistence. No product source changed for this correspondence review.
