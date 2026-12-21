# apps/worker

The Python worker processes VideoQ's asynchronous jobs. It uses SQS long polling
locally and on-prem, and runs through an AWS Lambda SQS trigger in the hosted service.

On-prem deployments use `Dockerfile.onprem` and the long-polling
`scripts/run_worker.py` entrypoint. It stops polling on SIGTERM and drains active
work. `SQS_JOB_TIMEOUT_SECONDS` defaults to 840 and must stay below both queue
visibility and the 900-second DB execution lease. Interrupted work remains
unacknowledged for retry. Start with the
[single-server guide](../../docs/guides/on-premises-single-server.md) for bundled
infrastructure, or the [Helm chart](../../charts/videoq/README.md) for a cluster
with site-managed queues, storage and inference.

## Execution topology

Python executes media jobs only: transcription, visual preparation, chunks and
finalizers. Search indexing and account deletion use the shared TypeScript
processors in `apps/api`: Cloudflare Queues/Workflows in the cloud, and
`node dist/background-worker.mjs` with dedicated SQS-compatible queues on-prem.

Transcription hands indexing to the dedicated search queue. A failed handoff
retries the media job; it never embeds or writes search vectors inline in Python.
Cloud transcription saves the indexing intent in the existing durable outbox.
On-prem Compose includes the Node worker; Helm requires it and separate search
and account queue URLs. Drain old shared deliveries and DLQs with the previous
release before upgrading. Do not deploy this cleanup until the hosted transport
cutover and legacy consumer drain have been verified.

The remaining media Lambda retains its queue, DLQ, logs and IAM identity. Keep
queue visibility and `JOB_LEASE_SECONDS` aligned with the media timeout as
specified in [deployment instructions](../../infra/DEPLOY.md).

## Application boundaries

`worker_python/use_cases/transcription.py` owns the PostgreSQL transcription
lifecycle: eligible states, claiming work, failure/retry decisions, segmented
processing selection, and indexing handoff. It accepts metadata and capabilities;
it imports no database, queue, provider, task adapter or environment configuration.
`use_cases/cloud_transcription.py` owns the revision-fenced cloud lifecycle,
including duplicate suppression, conditional begin, quota versus provider failure
classification and retry decisions. Its adapter decodes the signed API response,
loads secrets and invokes providers; successful saves own the atomic indexing outbox.
`tasks/transcription.py` selects the cloud/PostgreSQL runtime and assembles those
capabilities. PostgreSQL SQL, transactions, quota reservations, secret loading,
provider calls and deterministic queue delivery remain in the adapter.
`use_cases/transcription_source.py` owns source selection, edition restrictions and
quota handoff. The media pipeline supplies caption, uploaded-file and development
providers through capabilities and depends on a structural input contract rather
than the database row model. Uploaded media probing retains its existing quota
reservation before costly extraction; source selection does not reserve it twice.
`use_cases/uploaded_transcription.py` owns uploaded-media processing order:
probe duration, reserve rounded processing seconds, extract audio, recognize and
reject empty subtitles. Optional frame and focus cache failures are isolated so
that each cache still gets a chance and usable source-timestamped subtitles survive.
`pipeline/transcription.py` supplies file lifetime, FFmpeg, Whisper, environment
configuration and cache publication. Cache warnings retain exception types only.
`use_cases/segmented_transcription.py` owns plan reuse, pending-lane dispatch, bounded interval execution,
checkpoint/retry decisions and completion handoff. It
checks pending heads through injected capabilities: finalization requires the whole
plan to be done, even when the current continuation lane is empty. The adapter
supplies provider, queue and checkpoint capabilities. Local finalization retains
its database transaction; cloud finalization retains the internal API's atomic
outbox and does not send a second indexing job. Provider calls are skipped when
retrying delivery of a saved checkpoint. Source probing is also skipped on that
replay path. SQL and checkpoint paging remain adapter responsibilities.

`use_cases/visual_publication.py` owns immutable visual publication decisions:
registration before uploads, cleanup of losing attempts, and manifest recovery
and retry. Its ports use publication outcomes and selected chunk versions without
internal API routes or storage SDKs. `tasks/cloud_visuals.py` supplies the signed
API, object key layout, uploads and manifest generation. Ambiguous publication
failures leave potentially committed objects for recovery; only a confirmed
losing attempt removes its own keys. Existing task entrypoints remain unchanged.
`tests/test_visual_publication_use_case.py` exercises competing publications,
deletions, storage failures and retries without a database or object store;
`tests/test_cloud_visuals.py` verifies adapter integration and immutable keys.

`domain/srt.py` and `domain/scenes.py` own subtitle parsing, timestamps and scene
models. `use_cases/scene_splitting.py` owns token-budget checks, Unicode-safe text
splitting, lazy vector acquisition and ordered scene construction. The Otsu
adapter supplies tokenizer/embedding providers and NumPy kernels; it keeps the
existing accumulation precision and public entrypoints. Boundary tests inspect
all domain and use-case files, and prohibit domain imports of use cases.

`use_cases/job_execution.py` owns validated dispatch, retired/duplicate jobs,
workload-group checks, task arguments, completion and failure bookkeeping.
`lambda_handler.py` retains JSON/Base64 decoding, environment/bootstrap, registry
loading and safe log formatting. Job payload rules and grouping live in
`domain/jobs.py`; `contracts.py` and `job_routing.py` preserve existing adapter
entrypoints. `domain/video_status.py` owns processing statuses.

`use_cases/visual_manifest.py` owns publication readiness, overview selection and
size-bounded thinning. The pipeline supplies sample reads and JSON encoding;
immutable storage keys and the existing wire representation remain adapters.
Manifest thinning retains the full overview lookup and selected chunk versions.

Keep conditional claims and writes atomic in persistence adapters. In particular,
a completion must preserve concurrent edits/deletion, and a queue failure after
save must retry the indexing handoff without transcribing again.
`tests/test_architecture_boundaries.py` enforces imports for extracted use cases;
`tests/test_transcription_use_case.py` tests lifecycle decisions with plain metadata.
Run these with the existing resume, persistence, cloud and segmented checks:

```bash
uv run --frozen --extra dev pytest -q tests/test_architecture_boundaries.py tests/test_visual_publication_use_case.py tests/test_cloud_visuals.py tests/test_transcription_use_case.py tests/test_segmented_transcription_use_case.py tests/test_transcription_resume.py tests/test_transcription_persistence.py tests/test_cloud_transcription.py tests/test_segmented_transcription.py
```

Set `DATABASE_URL` to a disposable PostgreSQL database for the persistence and
segmented checks; otherwise those cases are skipped.

## Job contract

The API sends the following native JSON to SQS:

```json
{
  "type": "transcribe_video",
  "job_id": "uuid",
  "payload": { "video_id": 123 }
}
```

Supported operations:

| type | Operation |
|---|---|
| `transcribe_video` | FFmpeg / Whisper / YouTube transcription, preserving original subtitle cues |
| `transcribe_video_chunk` | Transcribe a bounded interval and save its result in PostgreSQL |
| `finish_video_transcription` | Join completed intervals and enqueue indexing and visual caches |
| `build_video_visual_chunk` | Build one bounded chunk of the optional visual caches |
| `finish_video_visuals` | Publish the visual caches once every chunk is saved |
| `build_video_visuals` | Compatibility: move an older queued whole-video job to the chunk pipeline |

`payload` is an object containing only the arguments for the job. Video jobs accept
`video_id` as an integer from 1 through JavaScript's maximum safe integer. Strings,
fractions, and booleans are not converted to IDs. Search/account message shapes
remain available to producers, while their execution belongs to TypeScript.
The worker applies the same validation when sending and receiving jobs, rejecting
invalid input before acquiring an execution lease. For SQS batches, only invalid
messages are returned as failures; processing continues for the others.

`videos.transcript` stores the original SRT cue timestamps returned by transcription
or a manual edit. Otsu grouping runs during indexing and writes only to
`scene_embeddings`; playback and subtitle-window tools keep the original cues.
Indexing still checks the original saved transcript under the video row lock before
replacing vectors. No database migration is required. Existing grouped transcripts
remain readable, but reindexing cannot recover their lost cue boundaries. Recover
those only from a preserved source transcript or an explicit re-transcription.

## Structure

```text
worker_python/
├── lambda_handler.py
├── contracts.py
├── video_sql.py
├── pipeline/
└── tasks/
```

The worker uses only the modern schema and native job types.

Because SQS delivers messages at least once, the worker claims `job_executions.job_id`
with a 15-minute lease. Completed duplicates are skipped, and interrupted jobs can
resume after the lease expires. Follow-up job IDs are derived deterministically
from the parent job, so retrying a parent does not create extra follow-up jobs.
Apply `0011_job_delivery_guards.sql` before updating the worker.

Uploaded-video processing also requires `0031_resumable_transcription.sql` and
`0037_resumable_transcription_fallback.sql`.
The parent reserves processing quota once and creates a persisted plan with
configured intervals for hosted and local inference.
Finish incomplete plans of any other interval size before upgrading.
Four SQS lanes process the intervals; each saved checkpoint
enqueues the next interval in its lane. Results and follow-up IDs survive retries,
so delivery failures after saving do not call Whisper again for that interval.
All intervals must be saved before the finalizer joins source-relative timestamps
into SRT. Video deletion, source replacement, and transcript edits fence out stale
results. Checkpoints are deleted by foreign-key cascade when the video is deleted.

## Key environment variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL |
| `SQS_QUEUE_URL` | Default / legacy queue; also used by the local poller |
| `SQS_MEDIA_QUEUE_URL`, `SQS_SEARCH_QUEUE_URL`, `SQS_ACCOUNT_QUEUE_URL` | Optional per-group routing overrides (API and Python producers) |
| `OPENAI_API_KEY` | Legacy direct OpenAI / local SDK placeholder |
| `WHISPER_BACKEND` | `workers-ai` (cloud), `openai` (direct) or `local` (on-premises) |
| `WHISPER_LOCAL_URL` | Private API base for `local`: native Mac whisper.cpp has no `/v1` suffix with the documented launch command; the Kubernetes gateway includes `/v1` |
| `EMBEDDING_MODEL` | Defaults to `text-embedding-3-small`; set the actual served alias for a private model |
| `USE_S3_STORAGE` | Enable S3-compatible object storage |
| `R2_BUCKET_NAME` / `R2_S3_ENDPOINT` / `R2_S3_REGION` | R2 bucket / endpoint / region |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | R2 S3 API token (use these names in Lambda's `APP_PARAM_NAME` JSON; `AWS_ACCESS_KEY_ID` is reserved for the execution role) |
| `DB_PARAM_NAME` / `APP_PARAM_NAME` | SSM SecureString parameters (JSON), read by production Lambda at startup |
| `USER_SECRET_ENCRYPTION_KEY` | AES-256-GCM key for decrypting user secrets |
| `USER_SECRET_ENCRYPTION_KEY_PREVIOUS` | Optional decrypt-only fallback during a key rotation ([procedure](../../docs/operations/user-secret-key-rotation.md)) |
| `ENABLE_HEAVY_PIPELINE` | Enable heavy processing such as transcription |
| `FFMPEG_PROCESS_TIMEOUT_SECONDS` | Wall-clock time limit for FFmpeg / ffprobe (default: 600 seconds) |
| `MEDIA_PROCESS_CPU_TIME_LIMIT_SECONDS` | CPU time limit for media subprocesses (default: 300 seconds) |
| `MEDIA_PROCESS_MEMORY_LIMIT_MB` | Address space limit for media subprocesses on Linux (default: 2,048 MiB) |
| `MEDIA_PROCESS_OUTPUT_FILE_SIZE_LIMIT_MB` | File size limit for files written by media subprocesses (default: 1,024 MiB) |

On-premises Kubernetes uses whisper.cpp on CPU and vLLM on NVIDIA, behind a
private VAD/normalization gateway. Mac development can use native whisper.cpp
with Metal. All use `WHISPER_BACKEND=local` and real segment timestamps; the
operator selects weights before serving. Kubernetes gateway URLs include `/v1`.
The native Mac launch command exposes `/audio/transcriptions` without `/v1`.
See [local inference](../../docs/guides/local-inference.md).

`WHISPER_CHUNK_SECONDS` controls durable worker intervals (30–300 seconds,
default 300). The CPU profile uses 30 seconds. GPU dynamic batching is separate:
the gateway forwards speech spans concurrently to vLLM, without waiting for a
batch of uploaded videos.

Cloud transcription uses Workers AI’s `@cf/openai/whisper-large-v3-turbo` model with real segment timestamps. See
[the switch runbook](../../docs/operations/openai-transcription.md).

Dedicated storage credentials are selected from `R2_ACCESS_KEY_ID` /
`R2_SECRET_ACCESS_KEY` first, then `AWS_S3_ACCESS_KEY_ID` / `AWS_S3_SECRET_ACCESS_KEY`.
Both values in the selected pair must be set; values are never mixed across pairs
or with Lambda execution role credentials. Without dedicated settings, the worker
uses [Boto3's standard credential resolution](https://docs.aws.amazon.com/boto3/latest/guide/credentials.html),
including temporary credentials with `AWS_SESSION_TOKEN`.
For standard Amazon S3, unless a region is explicitly set, the SDK resolves it from
`AWS_DEFAULT_REGION` or the AWS configuration file. Custom endpoints default to `auto`.

R2 credentials loaded from SSM are also selected as a pair. Priority is given to
`R2_*` environment variables, then SSM `R2_*` values, then legacy SSM
`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` values. A partially configured selected
pair causes an error. Lambda execution role credentials remain unchanged.
Environment variables are updated only after all SSM parameters have been retrieved
and validated. Empty or non-object JSON, or a missing `DATABASE_URL` in the database
parameter, is not marked as loaded and is retried on the next invocation.
Even when legacy setting names are accepted as input, only the canonical `R2_*`
environment variables are populated.

Media processing limits must be positive integers. Uploads are parsed as individual
video files; playlists and external URL references are rejected. Processing that
exceeds a limit fails and is subject to the existing job retry mechanism.

Uploaded sources in object storage are read directly by FFmpeg/ffprobe with HTTP
range requests. The worker does not download the original video to Lambda's 5 GiB
temporary disk. Audio extraction, both visual caches, and visual backfills share
this path; local `MEDIA_ROOT` files are read in place. A fresh signed GET URL is
created for each subprocess, with an expiry longer than its process time limit.
HTTPS verifies the server certificate, network inputs cannot read local files,
and signed URLs are removed from subprocess diagnostics and command logging.

Each uploaded transcription job extracts at most 300 seconds of 64 kbps mono MP3
with a 16 MiB file cap and a 300-second subprocess deadline. Hosted calls use a 120-second timeout and local calls a 660-second timeout, each with at most two retries. Only
one interval's audio is stored
locally, and the next interval runs in a new invocation. Indexing and the two
optional visual caches have separate jobs; failed visual work cannot lose the
saved transcript. Each invocation still has Lambda's 900-second ceiling, so
unreadable media or unusually expensive intervals can fail and require retry.
`tests/test_remote_media.py` exercises real FFmpeg audio and frame extraction over
HTTP ranges, including a sparse 45.16 GB MP4 with its metadata beyond 5 GiB. This
checks large offsets without transferring or allocating 45 GB during the test;
it is not a benchmark of a real 45 GB recording.

RAGAS evaluation has been removed. Any remaining `evaluate_chat_log` messages exit
without running AI or database operations.

## Run locally

```bash
cd apps/worker
pip install -e ".[dev]"
python -m pytest tests/ -q
```

Recommended setup:

```bash
docker compose up -d postgres garage garage-init elasticmq worker background-worker
docker compose logs -f worker
```

To enqueue pending rows (both media and search queues and their workers must be running):

```bash
python scripts/process_pending.py
python scripts/process_pending.py --video-id 83
```

## Background job failure diagnostics

The on-prem media poller receives exactly one message per execution budget.
`SQS_MAX_MESSAGES` must be `1` (the default); larger values fail at startup before
opening a queue client. `SQS_JOB_TIMEOUT_SECONDS` defaults to 840 and must remain
below both visibility and the 900-second execution lease. A completed delivery
is deleted before receiving the next job, so a later timeout cannot replay an
earlier successful delivery merely because they shared a batch. Scale media
workers as separate consumers rather than increasing the receive batch size.

Python SQS/Lambda, the on-prem Node consumer and the optional Cloudflare queue
consumer emit structured `background_job_retry` / `background_queue_retry`
events. Correlate `job_id` with `message_id`; inspect `stage`, `attempts`,
`duration_ms`, `error_code` and `retryable`. Invalid input may have no validated
job identity, and attempts are unknown when the broker did not supply them.
The pollers request SQS `ApproximateReceiveCount`; Lambda supplies it in record
attributes. See [SQS ReceiveMessage](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/API_ReceiveMessage.html).

| Code | Operational meaning |
|---|---|
| `INVALID_JOB` | Decode, payload validation or queue-group admission failed |
| `JOB_BUSY` | A valid execution lease still belongs to another delivery |
| `JOB_IDENTITY_CONFLICT` | The job ID was reused with different work |
| `PROVIDER_RATE_LIMITED` | A dependency reported HTTP 429 |
| `PROVIDER_UNAVAILABLE` | A dependency reported HTTP 5xx |
| `DATABASE_UNAVAILABLE` | A recognized database connection/availability error |
| `DEADLINE_EXCEEDED` | The runtime surfaced a timeout exception |
| `EXECUTION_ABORTED` | The Node runtime surfaced an abort exception |
| `ACK_FAILED` | Execution finished but acknowledgement failed |
| `WORKER_EXECUTION_FAILED` | No more specific allowlisted fact was available |

`retryable: false` identifies a message that needs investigation; it does not
acknowledge or discard it. Existing retry and DLQ behavior remains in force.
The persisted execution failure marker remains `WORKER_EXECUTION_FAILED` for
compatibility with the internal API; use the correlated structured event for
the detailed classification. Wrapped exceptions may lose provider status and
then use the generic code. A Lambda hard kill cannot emit an application event;
inspect runtime timeout/error metrics as well.

Logs exclude payloads, user IDs, exception text/stack/causes, signed URLs, tokens,
receipt handles and provider response bodies. Classification uses only fixed
codes, recognized exception types and numeric status facts. Exceptions with
unreadable diagnostic properties fall back to the generic code.

## Lambda image

Production uses a **linux/arm64** container image in ECR.

```bash
docker buildx build --platform linux/arm64 -f Dockerfile -t videoq-worker .
```

The handler is `handler.handler`. Secrets are loaded from SSM SecureString
parameters (`DB_PARAM_NAME` / `APP_PARAM_NAME`).

The default `production` target excludes pip (including its vendored libraries),
uv and the local Runtime Interface Emulator. Lambda provides the Runtime API,
and the locked application dependencies and Runtime Interface Client remain.
For local Lambda emulation, build `--target lambda-local`; the development poller
does not require the emulator. Do not deploy the local target to production.

## Embedding diagnostics

Dimensions are fixed by `EMBEDDING_DIMENSIONS = 1536`. Hosted/private servers
receive `dimensions: 1536` through `/v1/embeddings`.

Run `python -m worker_python.check_embeddings` in a Python environment configured
with the worker's environment variables to validate settings and the database's
declared type. Model output is checked only with `--probe`, which may make requests
to a real model and incur charges.

Use the same provider and model as the API. Vectors from different models cannot be
mixed even when their dimensions match. No migration tool for existing data is
provided. See [configuration, diagnostics, and migration constraints](../../docs/guides/embeddings.md).

## Optional visual cache

By default, transcription of uploaded videos saves sparse representative images
and dense images at approximately 1 FPS. Set `VIDEO_VISUAL_ENABLED=false` to disable
this. The API's `focus_clip` reads dense images only for the requested interval.
Prepare existing videos with `python scripts/prepare_visual_frames.py --video-id 42`. Add `--dry-run` to inspect the source and expected chunk count without writing caches or queuing work. In cloud/D1 mode, configure `DEPLOYMENT_EDITION=cloud`, `PERSISTENCE_BACKEND=d1`, `WORKER_INTERNAL_API_ORIGIN`, and `WORKER_INTERNAL_API_SECRET` with the worker’s media storage settings; the command uses the signed internal API and does not connect to PostgreSQL.
See the [visual evidence guide](../../docs/guides/visual-evidence.md) for settings,
storage usage, deletion, and accuracy comparisons.

OpenAI-compatible embeddings can use `EMBEDDING_BASE_URL` and a separate
`EMBEDDING_API_KEY`. Unset values retain the shared provider base URL/key; `OPENAI_API_KEY` supplies the shared credential for OpenAI-compatible servers. Use the
same model and embedding endpoint in the API and worker. Local llama.cpp/vLLM
recipes and their common acceptance commands are in `charts/videoq-inference/README.md`.

### D1移行中の内部永続化API

この節はopt-inクライアントの契約です。対応するHono側APIとD1スキーマの配備が必要で、
Workerコードの配布だけではD1を有効にしません。設定未指定時は既存のPostgreSQL動作を維持します。
展開順序と検証の境界は[Worker API rollout](../../docs/operations/d1-worker-api-rollout.md)を参照してください。

`DEPLOYMENT_EDITION=cloud` または `PERSISTENCE_BACKEND=d1` の場合、
WorkerはHonoの署名付き業務APIを使います。
`WORKER_INTERNAL_API_ORIGIN` にAPIのHTTPS origin（パスなし）、
`WORKER_INTERNAL_API_SECRET` にAPI側と同じ32バイト以上のランダムな秘密値を設定してください。
Lambdaでは秘密値をAPP_PARAM_NAMEのJSONへ保存できます。
停止なしの鍵の入れ替えは[Worker内部API秘密値のローテーション](../../docs/operations/worker-internal-secret-rotation.md)を参照してください。
署名は60秒間有効で、操作・宛先・本文を含み、リダイレクトへ転送しません。
例外本文は送信せず、失敗コードだけを保存します。
D1設定時の旧PostgreSQL直接接続は明示的に拒否します。

接続済みの操作は次のとおりです。

- ジョブ台帳のclaim・heartbeat・完了・失敗
- アカウント削除（リース/削除依頼/無期限banを照合し、動画と所有レコードを段階削除）
- 動画の文字起こし開始・字幕保存・索引Outbox登録
- 処理時間の利用枠予約（月替わり・並行予約・重複加算をDB側で制御）
- 分割文字起こしの計画・チャンク保存・再開・音声なしの停止・最終確定
- 視覚解析の計画・チャンク保存・ready状態と版別manifest公開
- 全件再索引のIDページ取得・25件単位のSQS配送
- 初回索引と字幕編集後の再索引（共有の分割・Embedding生成、20件ずつの保存）

字幕の最終確定と索引Outboxは一緒に保存し、ユーザーが処理中に編集した字幕は保持します。
初回索引の配送待ちはEmbeddingを再生成せずに再試行します。
実動画アップロードの分割処理と、その後の視覚解析にも同じ内部APIクライアントを用意しています。
視覚チャンクは書き込みごとの不変キーへ保存し、DBが採用した版だけを公開します。
PUT前にattemptをD1へ登録し、未公開のまま期限切れになった版を定期回収します。
manifestも書き込みごとのキーを使い、古い回収が新しい採用版を削除しないようにします。
既存バケットの未登録オブジェクト照合、実R2障害試験、その他の業務操作・移行検証は未完了です。
本番切替は引き続き未実施です。

クラウドのアカウント削除は専用の軽量タスクを選び、PostgreSQLや動画処理モジュールを読み込まずに内部APIへ接続します。
各段階の前にジョブのheartbeatを更新し、1配送で最大500段階を実行します。失敗・予算超過時は残りのDB行から再開します。
動画はストレージ/Vectorize削除Outboxを同時に記録してから非表示にし、APIキー・LTI資格情報と所有データを処理した後でユーザー行を削除します。
物理ファイル/ベクトルの回収はAPI側のメンテナンスが再試行するため、SQSジョブ完了時点で全オブジェクトの削除完了を意味しません。
大量の関連行を含む外部キーCASCADEや、登録されていない古いR2/Vectorizeオブジェクトの照合は別途本番相当データで検証が必要です。

オンプレミスは `DEPLOYMENT_EDITION=onprem`、`PERSISTENCE_BACKEND=postgres` を使用します。
移行期間中のクラウドPostgreSQL継続は、さらに `MIGRATION_ALLOW_CLOUD_POSTGRES=true` が必要です。

D1の全件再索引はSQS search queueを必要とし、`SQS_SEARCH_QUEUE_URL` または共通の
`SQS_QUEUE_URL` を設定します。候補ページごとにAPIとWorkerのEmbedding設定・Vectorize次元を照合します。

For an existing completed upload in a deployed media worker, the native
`prepare_video_visuals` job accepts exactly `{ "video_id": 42 }`. Send it through
the media queue with a new stable `job_id` and the normal native message envelope.
It discovers the current source through the signed cloud API (or PostgreSQL on
premises), probes duration, and dispatches only visual chunk jobs. It does not
rerun transcription or scene embeddings. Repeated deliveries reuse the current
run and completed chunks. A worker image with this job registered is required.

### YouTube transcript provider

YouTube imports use [TranscriptAPI](https://transcriptapi.com/docs/api/).
Its HTTP 408 means a temporary upstream failure and requires a retry; it does
not mean that captions are missing. The worker retries 408, 429, 5xx and network failures twice
within the current job before saving a transcription failure, with one- and
two-second backoff and support for `Retry-After` seconds or HTTP dates. Delays
over 60 seconds are left to the existing SQS retry rather than blocking Lambda.
Only a 404 selects another caption kind. Diagnostic logs include the operation,
status, attempt and retry decision, without provider response bodies or keys.
Permanent failures (missing/invalid keys, provider credits and unavailable captions)
retain safe `YOUTUBE_*` reason codes and stop automatic queue retries. Temporary
failures retain `YOUTUBE_PROVIDER_UNAVAILABLE` and use the existing queue retry.
The Web detail page explains the saved reason in Japanese/English and offers
**Try again** after the user fixes the cause. `videos.retryYoutube` requires the
owner's browser session and the cloud YouTube feature; only an `error` YouTube
video can transition to `pending`. Both persistence adapters atomically save that
transition and a fresh transcription outbox task, preventing double-clicks from
registering duplicate tasks. Existing tags, transcript and processing reservations
are retained. An outbox failure rolls back the state change; a delivery failure is
recovered by scheduled outbox maintenance.

Users save their own TranscriptAPI key in Settings. A deployment-wide
`TRANSCRIPTAPI_API_KEY` overrides the saved key in both persistence modes.

`YOUTUBE_IMPORT_FUNDING=operator` (#2174) makes VideoQ pay TranscriptAPI: the
worker uses `TRANSCRIPTAPI_API_KEY` only, never reads a saved user key, and reuses
captions cached by YouTube video ID for 30 days (`youtube_transcript_cache`).
Without the key, imports fail as the retryable `YOUTUBE_PROVIDER_UNAVAILABLE`.
Set the same value on the API Worker, which enforces the monthly import
allowance. Any other value keeps the behavior above. See
`docs/operations/transcriptapi-operator-funding.md` for the switch-over.
Optional `TRANSCRIPTAPI_BASE_URL` (default `https://transcriptapi.com/api/v2`)
and `TRANSCRIPTAPI_TIMEOUT_SECONDS` (default `60`) configure worker requests.

When upgrading from SearchAPI, replace the saved key in Settings with a
TranscriptAPI key, or configure `TRANSCRIPTAPI_API_KEY`. SearchAPI credentials
are not valid with TranscriptAPI; `SEARCHAPI_*` environment variables are no
longer read. Existing encrypted storage columns, internal worker payload names,
and account RPC names retain their historical names for compatibility. No
schema migration or transcript re-indexing is required.

The worker discovers available tracks with `/youtube/info`, tries manual
captions before automatic captions (English first within each kind, then the
first available language, matching the previous provider defaults), and converts timestamped segments to the
same SRT format used by indexing. Existing transcripts and uploaded-file
transcription are unaffected.
