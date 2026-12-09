# YouTube original description (#1896, #1959, #1960, #1962)

Status: implemented on a branch; not deployed. The retrieval switch (#1960) and the
periodic refresh (#1962) must be released together. Read-only editing (#1961) and
the migration of existing rows (#1963) are separate changes.

## Source

YouTube Data API v3 [`videos.list`](https://developers.google.com/youtube/v3/docs/videos/list)
with `part=snippet`. VideoQ stores `snippet.description`, the creator's default
language, and never `snippet.localized`. Up to 50 comma-separated IDs can be sent
per request, and invalid or inaccessible IDs are omitted from `items`. Captions
still use TranscriptAPI.

One service-managed Google API key is read from the optional server secret
`YOUTUBE_DATA_API_KEY`. It is not a per-user setting. Without it, deployment,
startup, registration and captions work as before; only descriptions are not
retrieved. The key is sent in the `X-Goog-Api-Key` header, never in the URL.

Only validated 11-character video IDs go to the fixed HTTPS origin. Redirects are
rejected, each request times out after ten seconds and the response is bounded to
2 MiB. Original newlines, Unicode, links and chapters are kept; NUL, unpaired
surrogates and text over 100,000 code points are rejected rather than truncated.
HTML is stored as text and must stay inert in the React rendering. Logs contain
only internal video IDs, counts and stable error codes.

## Registration

After the video/outbox transaction commits, Web and MCP registrations make one
best-effort request before dispatching caption work. Success replaces the
Description (an empty original stores an empty Description) and records
`youtube_description_fetched_at`. Nothing is appended. An idempotent replay does
not fetch again. The creation response keeps the transient
`youtube_description_import` outcome (`imported`, `empty`, `unavailable`,
`too_large`).

A registration whose retrieval failed has no fetch time, so it is not retried.

## Refresh and retention

The [Developer Policies](https://developers.google.com/youtube/terms/developer-policies)
(III.E.4) require refreshing or deleting stored API data within 30 calendar days.

Only rows with a fetch time are touched. Rows registered earlier may contain
user-typed text and are never overwritten or cleared (#1963 decides their
migration).

The job runs in the daily maintenance (`17 3 * * *`): the Workers cron trigger,
and the `retention` CronJob of the Node runtime. It does not run in the more
frequent recovery sweep, and is skipped while application traffic is paused.

1. **Expire.** Descriptions fetched more than 29 days ago are cleared. This needs
   no API key and runs before any provider request. The one-day margin matches the
   daily cadence. A missed daily run delays expiry and should be investigated.
2. **Refresh.** Rows fetched more than 25 days ago are taken oldest first, 50 IDs
   per request and at most 20 requests (1,000 rows) per run. D1 applies each
   request's changes in one batch.
3. **Unavailable videos.** The first time a video is absent from a successful
   response, only `youtube_description_missing_at` is recorded. If a later run (at
   least 12 hours afterwards) finds it absent again, the Description is cleared
   and the video is rechecked after the normal interval. A single response can
   therefore never remove text through this path.

HTTP errors other than 404 (authentication, quota, server errors) and network
failures stop the run without changing rows. A malformed or oversized response, or
a 404, skips that batch only. The next run retries. During a long outage, expiry
still clears text at 29 days and a later successful run restores it.

Updates only apply while a row is still due, so repeated, overlapping or
interrupted runs are safe.

Capacity: each row has about four daily attempts between day 25 and day 29. One
thousand rows per day sustains about 25,000 YouTube videos spread evenly. If more
than about 4,000 fall due on the same days (for example after a bulk migration),
raise the per-run limit or spread the work before it expires.

## Operations

Counts (`expired`, `due`, `refreshed`, `markedMissing`, `clearedMissing`,
`invalid`, `failedBatches`) appear as `youtubeDescriptions` in the
`scheduled_delivery_retention` log event. Provider failures also emit
`youtube_description_refresh_failed` with a status code. `due` staying at 1000
indicates a backlog.

Quota: a read usually costs 1 unit and the default allocation is 10,000 units per
day ([quota costs](https://developers.google.com/youtube/data/determine_quota_cost)).
This design uses at most 20 units per day for refresh plus one per new YouTube
registration. Check usage on the Google Cloud console's Quotas page.

### Setting the production key

1. In a Google Cloud project, enable YouTube Data API v3 and create an API key
   restricted to that API.
2. Add it to the `videoq-api` Worker as the secret `YOUTUBE_DATA_API_KEY`
   (`wrangler secret put YOUTUBE_DATA_API_KEY --env production`, from a private
   terminal). The command creates a new Worker version and deploys it
   immediately. This is an external Worker-secret change: follow the release
   reconciliation procedure in `infra/TERRAFORM.md` before resuming CD. Later
   releases inherit the secret.
3. Register a test video and check for the `youtube_description_import` log code
   `REPLACED`.

Apply the D1 migration before the new code serves traffic, through the normal
release. The Node runtime reads the same variable, for API and maintenance
processes; the on-premises edition has no YouTube feature.
