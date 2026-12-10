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
`YOUTUBE_DATA_API_KEY`. It is not a per-user setting. The production Worker is
moving to a [Cloudflare Secrets Store](https://developers.cloudflare.com/secrets-store/)
binding read with `await env.YOUTUBE_DATA_API_KEY.get()`. Until migration step 4
below is released (`SECRETS_STORE.api.store_id` is empty), it is still the
existing Worker secret, inherited by every release. The code accepts both; the
Node runtime and local `.dev.vars` provide a plain string. Without it, or when the Secrets Store
secret cannot be read, deployment, startup, registration and captions work as
before; only descriptions are not retrieved (`MISSING_KEY`). The key is sent in
the `X-Goog-Api-Key` header, never in the URL.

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
also needs `YOUTUBE_DATA_API_KEY`. It is not a secret: set it as a reviewed
`vars` entry of the production Worker in `apps/api/wrangler.jsonc`, or as an
environment variable of the Node maintenance process.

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

### Developer policy wording (III.A)

The terms state that VideoQ uses YouTube API Services and that using the YouTube
features means being bound by the YouTube Terms of Service (III.A.1). The privacy
policy states the use of YouTube API Services, what is sent, stored, shown and
deleted, and links the Google Privacy Policy; registration agrees to both
documents (III.A.2). Legal URLs are rendered as links.

Still for the maintainer: the terms require advance notice of changes (section 9),
so decide the notice and effective date. Display requirements elsewhere in the
policies have not been reviewed.

### Setting the production key (#1972)

Terraform never receives the key (repository policy:
[Terraform never holds secret values](../operations/terraform-secrets.md)). The `text` of a `secret_text` binding of
`cloudflare_worker_version` (provider 5.29) is Sensitive but not write-only, so
the earlier release, which uploaded the GitHub secret as `secret_text`, wrote the
key into `videoq/prod/workers/api.tfstate` and into each plan. Now:

| Part | Holds |
|---|---|
| Cloudflare Secrets Store (account store, secret `VIDEOQ_YOUTUBE_DATA_API_KEY`, scope `workers`) | The value. Created and rotated outside Terraform. |
| `SECRETS_STORE` in `.github/scripts/terraform-cloudflare-release.cjs` | Store ID and secret name only. The release adds a `secrets_store_secret` binding (`store_id`, `secret_name`). |
| API release state and plan | The reference above. No value. |
| Worker | Reads the value at request time with `get()`. |

The release refuses (`SECRET_VALUE_MUST_NOT_REACH_TERRAFORM`) to write tfvars that
contain a `secret_text` / `secret_key` binding or any binding carrying `text`,
`key_base64` or `key_jwk` other than `plain_text` / `json`, and refuses to apply a
plan whose new Worker version carries such a value. Other Worker secrets are
inherited (`inherit`) and carry no value either.

Why Secrets Store and not a Worker secret set with `wrangler secret put`: a
Worker secret change creates and deploys a new version outside Terraform. The
active-version guard then blocks CD until `Reconcile API release ownership`
adopts it, and adding a new binding that way is rejected by the reconciliation
(`RECONCILE_BINDINGS_CHANGED`). A Secrets Store value changes without a new
version, so rotation needs neither a deployment nor a reconciliation. Limits
(open beta): one store per account and 100 secrets per account.

Requirements: the `CLOUDFLARE_API_TOKEN` of the `production-app` environment
needs **Account Secrets Store Edit**; Cloudflare requires it to deploy a Worker
version that binds a Secrets Store secret (it does not reveal values). The secret
scope must include `workers`.

After step 4 every `videoq-api` version carries the Secrets Store binding, so
every other path that creates a new `videoq-api` version is affected too, not only
the release. Known paths: `api-aws-key-rotation.yml`
(`infra/scripts/rotate_api_aws_key.py`, `PATCH /secrets-bulk`, environment
`production-infra`, its own `CLOUDFLARE_API_TOKEN`) and the cutover/maintenance
scripts that `PATCH .../settings` with every other binding as `inherit`
(`.github/scripts/cutover-*.cjs`). Whether Cloudflare checks the Secrets Store
permission on these endpoints when the binding is only carried over is not
verified. Before step 4, either grant **Account Secrets Store Edit** to each of
those tokens or confirm on a non-production Worker with a Secrets Store binding
that the endpoint works without it.

#### One-time migration (the key must never go missing)

Do the steps in order. Until step 4 is released, every API release inherits the
current Worker secret, so production keeps its key.

1. Releasing this change (with `store_id` still empty) stops writing the key into
   Terraform: the release inherits the existing Worker secret. After that release,
   check the state without printing values:

   ```sh
   node infra/bin/terraform-r2.cjs -chdir=infra/cloudflare-releases/api init -input=false
   node infra/bin/terraform-r2.cjs -chdir=infra/cloudflare-releases/api state pull \
     | jq '[.. | objects | select(has("type") and has("name") and (.type == "secret_text" or .type == "secret_key")) | select((.text // .key_base64 // .key_jwk) != null)] | length'
   ```

   It must print `0`. Then delete the GitHub secret `YOUTUBE_DATA_API_KEY` of
   `production-app`; nothing reads it any more.
2. In Google Cloud, create a **new** API key restricted to YouTube Data API v3. The
   old key was stored in Terraform state and plans and must be retired (step 6).
3. Create the account store if the account has none, and the secret, entering the
   new key at the prompt (never on the command line):

   ```sh
   npx wrangler secrets-store store list --remote
   npx wrangler secrets-store store create videoq --remote   # only if none exists
   npx wrangler secrets-store secret create <STORE_ID> \
     --name VIDEOQ_YOUTUBE_DATA_API_KEY --scopes workers --remote
   ```

   Add **Account Secrets Store Edit** to the release token, and handle the other
   tokens listed under Requirements (at least the `production-infra` token used
   by `api-aws-key-rotation.yml`).
4. Set `SECRETS_STORE.api.store_id` to the 32-character store ID in a reviewed
   change and release it. The new version binds the store secret in place of the
   Worker secret. If the store, secret, scope or token permission is wrong the
   release fails before or during apply and the previous version (old key) stays
   active.
5. Register a test video and check the `youtube_description_import` log code
   `REPLACED`, and repeat the state check of step 1.
6. Delete the old API key in Google Cloud. Older Worker versions still contain it
   as a Worker secret; a rollback to one of them only disables description
   retrieval until the next release.

#### Rotation

1. Create a new restricted key in Google Cloud.
2. Replace the value (the prompt asks for it):

   ```sh
   npx wrangler secrets-store secret list <STORE_ID> --remote
   npx wrangler secrets-store secret update <STORE_ID> --secret-id <SECRET_ID> --remote
   ```

   No release, deployment or reconciliation is needed; all versions bound to the
   secret use the new value.
3. Confirm `REPLACED` for a test registration, then delete the old key.

### Releasing the D1 migration

The ordinary CD does not apply a pending D1 migration: its `Drizzle DB Migrate` job
fails with `D1_MIGRATION_REQUIRES_DRAINED_WRITERS`, and the API is not deployed.
After merging, run the `Controlled D1 Schema Maintenance` workflow from `main`
(it pauses application writes, drains background work, applies the migration and
resumes), then re-run the failed CD jobs. The added columns are nullable, so the
previous code keeps working in between.

The Node runtime reads the same variable, for API and maintenance
processes; the on-premises edition has no YouTube feature.
