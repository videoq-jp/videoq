# YouTube original description import (#1896)

Status: implementation and verification in progress; not deployed.

A new Web or MCP YouTube registration uses the shared video management service.
After the video/outbox transaction commits, the API makes one best-effort metadata
request, then dispatches caption work. An idempotent creation replay skips this
step; Python caption retries do not invoke it. The database append also rejects
an identical block, including concurrent duplicate calls.

The existing cloud-only YouTube feature gate is unchanged. PostgreSQL tests
verify persistence compatibility; they do not enable YouTube in the on-prem edition.

The provider is the existing TranscriptAPI account. Its
[official API reference](https://transcriptapi.com/docs/api/#video-metadata)
documents `GET /api/v2/youtube/video/metadata`, a string `description` and matching
`videoId`, one credit per request, and a five-minute provider cache. The free
`/youtube/info` endpoint discovers caption languages and does not provide the
original description. No `details` or `related` expansion is requested. These
facts were checked on 2026-12-05; billing is controlled by the provider.

The server uses an optional `TRANSCRIPTAPI_API_KEY`, or decrypts the existing
video owner's encrypted key from Settings. Node API deployments using a managed
worker key must also provide it to the API process. No new key is required when
using an existing owner key. Missing/invalid keys, non-public videos, network
failures, provider rate limits and exhausted credits leave manual text intact
and do not fail registration or caption processing.

Only a validated 11-character YouTube identity is sent to the fixed HTTPS origin,
using an Authorization header. Redirects are rejected, the request timeout is ten
seconds, and the decoded response is bounded to 256 KiB. No inline retry creates
extra metadata requests. Original newlines, Unicode, links and chapters are kept;
NUL, unpaired surrogates, malformed/wrong-video metadata and over-limit content are
rejected instead of replaced or truncated. The combined Description limit is
100,000 Unicode code points. HTML is stored as text and must remain inert in the
existing React rendering, not be passed to a raw HTML sink.

Empty descriptions are filled directly. Otherwise an explicit YouTube source
separator is appended. A single owner-scoped SQL UPDATE appends to the latest
Description, rather than writing back a pre-request snapshot, so concurrent
manual edits are preserved. If the video was deleted or its source changed, the
append is skipped. D1 and PostgreSQL use the same scope, duplicate and length
checks. Stable diagnostic events contain only the internal video ID and an
outcome/error code; credentials, source text, provider bodies and exceptions are
not logged.

The owned creation response includes a transient `youtube_description_import`
outcome (`imported`, `empty`, `unavailable`, or `too_large`). Web shows retrieval
and size failures as a warning while keeping registration successful and the
modal open for review; MCP receives the same outcome. This creation-only hint is
not a stored video processing status or a claim about caption success.

This is a best-effort registration enhancement, not a durable backfill job.
Process termination after creation but before this step can leave a video without
an imported description. Retrying the same idempotency key retains that video and
does not repeat a billable import. Existing-video backfill, periodic sync, manual
refresh and AI summaries are outside this issue's scope.
