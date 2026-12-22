# YouTube recovery completion (#1882)

Status: implementation in progress. The current deployed retry operation does
not yet enforce all of this contract.

Each manual retry gets a fresh generation token. An initial legacy delivery has
no token; after the first manual retry it is superseded. A queued old delivery
must stop before calling a provider, and an old in-flight delivery must not
change a newer attempt's status, transcript, processing reservation, or index.
Snapshot begin/finish operations compare the generation inside the database
write fence, independently of the source-revision protection for transcript edits.

A durable per-video recovery record owns the current generation, automatic
attempt count/queued-retry state, and manual retry budget. It is deleted with
the video. A manual retry accepts only an owned failed YouTube video, at most
five times in a rolling 24-hour window, with a 60-second minimum interval.
The record keeps at most five accepted timestamps, expires each separately, and
uses the oldest remaining timestamp to determine the next available admission.
Admission, generation replacement, index-revision invalidation and fresh outbox
insertion commit together. Queue delivery is recovered by the existing outbox;
an enqueue transport failure does not undo an already accepted request.

A manual retry supersedes any scheduled automatic retry. A processing/pending
video cannot be manually retried. Each generation permits at most five automatic
executions for transient failures. Missing/invalid keys, provider credits,
unavailable captions and processing quota failures stop automatic execution.
The atomic begin fence also rejects a sixth execution if queue acknowledgement
is lost after the final attempt. Retry admission never guarantees provider success.

Keep the same video ID, course membership, tags, transcript, processing quota
reservation and existing index until a successful replacement transcript is
saved. A failed attempt retains available data. YouTube imports have no segmented
transcription checkpoint to reuse; indexing failures retry transcription and its
normal indexing handoff. Previously reserved processing seconds are reused;
TranscriptAPI may charge for a new request, so the UI must explain this.

The recovery UI distinguishes automatic retry pending, manual request accepted,
processing, completed and failed/stopped, shows safe failure guidance and the
remaining manual cooldown/budget, and retains the action after admission errors.
Permanent provider restrictions need an explanation and a remedy; no guarantee
of successful recovery or audio-download fallback is implied.

Deployment must include D1/PostgreSQL migrations before the new API or worker.
Reapply `infra/sql/neon-security.sql` after PostgreSQL migration: API access
includes the recovery table; workers can read the generation/automatic counters
and insert/update automatic execution state, but cannot change manual budgets
or replace generations. Generation is encoded in the existing job ID, keeping the strict wire payload
and its canonical hash unchanged. Deploy the generation-aware consumers before enabling the new producer when
possible. Cloud workers still on the old release cannot pass the new API begin
fence for manual generations and must redeliver until upgraded. For on-prem,
stop and drain the old PostgreSQL transcription/index consumers, migrate, and
restart the new API/worker together; old SQL writers do not enforce generations.
A new worker receiving a recovery job from an older persistence API must retry,
not acknowledge the job as missing.
