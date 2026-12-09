# YouTube original description (#1896, #1959, #1960–#1963)

Status: implemented on a branch; not deployed. The retrieval switch (#1960), the
periodic refresh (#1962) and read-only editing (#1961) must be released together.
The migration of existing rows (#1963) is off until the maintainer enables it.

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

### Retrying the first fetch

VideoQ marks every YouTube video it creates (Web, MCP and Moodle synchronisation)
with `youtube_description_pending_at`. Their Description can only be written by
VideoQ, so while it is empty and never fetched the daily job requests it again.
This covers a missing key, quota or provider failures at registration, and videos
registered between the release and the production key being set. Rows that existed
before the migration have no mark and are not touched.

Rows that fail again (including videos that are unavailable) move behind the other
waiting rows. They are retried indefinitely, using only requests that the refresh
leaves unused.

## Read-only Description

A YouTube video's Description is never written from client input. Empty or
unchanged values are accepted and ignored, so existing clients that echo the form
keep working. Any other value is a `description` validation error. Title,
transcript and tags stay editable, and uploaded videos are unaffected.

| Entry point | Behaviour |
|---|---|
| `videos.createYoutube`, MCP `create_youtube_video` | Non-empty text is rejected; the row is created with an empty Description. A replay of an already accepted idempotency key that carried text still returns the original video. |
| `videos.update` (`patchUserVideo`) | Changing text is rejected before anything is written, including other fields in the same request. |
| LTI material management | `descriptionEditable: false`; changing text is rejected and no operation is recorded. |
| Web registration and edit screens | No input at registration; read-only with an explanation when editing. Neither sends the field. |

Moodle (LMS) synchronisation creates YouTube videos with an empty Description and
does not request one itself; the daily job fills it in.

## Refresh and retention

The [Developer Policies](https://developers.google.com/youtube/terms/developer-policies)
(III.E.4) require refreshing or deleting stored API data within 30 calendar days.

By default only rows with a fetch time, and the marked rows awaiting a first fetch,
are touched. Rows registered earlier may contain user-typed text and are never
overwritten or cleared unless the backfill below is enabled.

The job runs in the daily maintenance (`17 3 * * *`): the Workers cron trigger,
and the `retention` CronJob of the Node runtime. It does not run in the more
frequent recovery sweep, and is skipped while application traffic is paused.

1. **Expire.** Descriptions fetched more than 28 days ago are cleared. This needs
   no API key and runs before any provider request. Start times vary slightly, so
   the text is removed by the run about 28 or 29 days after the fetch, and one
   further missed run still stays within 30 days. Missed runs, including those
   skipped while traffic is paused, should be investigated.
2. **Refresh.** Rows fetched more than 24 days ago are taken oldest first, 50 IDs
   per request and at most 20 requests (1,000 rows) per run. D1 applies each
   request's changes in one batch.
3. **First fetches.** Requests left unused go to rows awaiting a first fetch (see
   above).
4. **Unavailable videos.** The first time a video is absent from a successful
   response, only `youtube_description_missing_at` is recorded. If a later run (at
   least 12 hours afterwards) finds it absent again, the Description is cleared
   and the video is rechecked after the normal interval. A single response can
   therefore never remove text through this path.

HTTP errors other than 404 (authentication, quota, server errors) and network
failures stop the run without changing rows. A malformed or oversized response, or
a 404, skips that batch only. The next run retries. During a long outage, expiry
still clears text at 28 days and a later successful run restores it.

Updates only apply while a row is still due, so repeated, overlapping or
interrupted runs are safe.

Capacity: each row has about four daily attempts between day 24 and day 28. One
thousand rows per day sustains about 24,000 YouTube videos spread evenly. If more
than about 4,000 fall due on the same days (for example after a bulk migration),
raise the per-run limit or spread the work before it expires.

## Existing videos (#1963)

This concerns rows that existed before the migration: they have neither a fetch
time nor a pending mark.

### 1. Count them (read only)

`apps/api/scripts/youtube-description-categories.sql` is a single `SELECT` that
returns counts only. Run it after the migration that adds the fetch time.

| Category | Meaning |
|---|---|
| `awaiting_fetch` | Created after the migration and not fetched yet. Handled by the daily job; the backfill does not touch it. |
| `empty` | No Description. |
| `manual_and_imported` | Contains the old import's separator line for the same video: typed text followed by the imported description. |
| `manual_only` | LMS managed, or registered before the old import was merged (2026-12-05T18:32:19Z), so no import wrote it. |
| `imported_or_manual` | The old import stored its text without a marker when the field was empty, so this cannot be told apart from typed text. |
| `data_api` | Already fetched through the Data API. |

"Imported only" therefore has no exact count; treat `imported_or_manual` as
possibly containing typed text.

From `apps/api`, for the production D1 database (use `--command`: with `--remote`,
`--file` runs an import and does not print the rows):

```sh
npx wrangler d1 execute videoq-prod-db --env production --remote \
  --command "$(cat scripts/youtube-description-categories.sql)"
```

For PostgreSQL, with the connection string of the target database:

```sh
PGOPTIONS='-c default_transaction_read_only=on' \
  psql "$DATABASE_URL" -f scripts/youtube-description-categories.sql
```

### 2. Decide

Record the counts and the decision on #1963. The backfill replaces typed text with
the YouTube description, or empties it when the video is unavailable, and VideoQ
keeps no copy. If any of that text must survive or its owners must be told, do so
first. The backfill cannot be limited to some categories.

### 3. Run

The backfill is off unless `YOUTUBE_DESCRIPTION_BACKFILL` is exactly `true`, and it
also needs `YOUTUBE_DATA_API_KEY`. Set it the same way as the key (Worker secret,
or environment variable of the Node maintenance process).

It runs inside the daily refresh and only uses requests that due rows and first
fetches leave unused, so all of them together stay within 20 requests (1,000 rows) per
day. Each replaced row gets a fetch time, so a stopped or failed run resumes with
the remainder, and disabling the setting stops it. Rows replaced earlier stay
replaced. An unavailable video is cleared only after two separate runs. Rows with
an unusable video ID, unusable text or a persistently failing response keep their
current text and need to be checked by hand.

Progress is `youtubeDescriptions.backfill` in the maintenance log. When it stays
at 0 and the count query shows only `data_api` and `awaiting_fetch` (plus anything
left over above), remove the setting.

## Operations

Counts (`expired`, `due`, `refreshed`, `markedMissing`, `clearedMissing`,
`invalid`, `failedBatches`, `pending`, `backfill`) appear as `youtubeDescriptions` in the
`scheduled_delivery_retention` log event. Provider failures also emit
`youtube_description_refresh_failed` with a status code. `due` staying at 1000
indicates a backlog.

Quota: a read usually costs 1 unit and the default allocation is 10,000 units per
day ([quota costs](https://developers.google.com/youtube/data/determine_quota_cost)).
This design uses at most 20 units per day in the daily job plus one per new YouTube
registration. Check usage on the Google Cloud console's Quotas page.

### Developer policy work that is still open

Do not set the production key until the maintainer has covered section III.A of the
[Developer Policies](https://developers.google.com/youtube/terms/developer-policies).
Compared with the current terms and privacy text (`apps/web` translations):

- The terms ask users to check the YouTube Terms of Service, but do not state that
  using VideoQ means agreeing to be bound by them (III.A.1).
- The privacy policy does not say that VideoQ uses YouTube API Services, and links
  the Google Privacy Policy only for the embedded player (III.A.2).
- III.A.2 also requires agreement to the privacy policy before features are used,
  and describes what the policy must explain. This has not been reviewed.

Display requirements elsewhere in the policies have not been reviewed either. The
wording is a legal decision and is not part of this change.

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

### Releasing the D1 migration

The ordinary CD does not apply a pending D1 migration: its `Drizzle DB Migrate` job
fails with `D1_MIGRATION_REQUIRES_DRAINED_WRITERS`, and the API is not deployed.
After merging, run the `Controlled D1 Schema Maintenance` workflow from `main`
(it pauses application writes, drains background work, applies the migration and
resumes), then re-run the failed CD jobs. The added columns are nullable, so the
previous code keeps working in between.

The Node runtime reads the same variable, for API and maintenance
processes; the on-premises edition has no YouTube feature.
