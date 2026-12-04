# Published LangChain integration migration

Tracking: #1900, #1901, #1902, #1903. This record distinguishes implemented work
from deployment verification; it is not a claim that the migration is complete.

## Workers AI (#1901)

The API imports the registry package `@videoq-jp/langchainjs-cloudflare` (resolution 0.1.3) with the existing LangChain Core/LangGraph peers. The lockfile
records the registry source and integrity; no local source/tarball dependency is
used. Workers AI chat and visual inspection use `ChatCloudflareWorkersAI`;
embeddings use `CloudflareWorkersAIEmbeddings`.

| Responsibility | Owner after migration |
| --- | --- |
| Native model request, tool/message conversion, reasoning replay, SSE decoding | npm library |
| Search/document task prefixes, newline and embedding fingerprint contract | VideoQ |
| Strict output dimension/order/finite/nonzero validation | VideoQ boundary |
| Cost ledger, operation purpose, timeout/caller abort, retry policy | VideoQ |
| Tool-decision/schema separation and search_scenes nullable-selection serving workaround | VideoQ model adapter |
| Image selection, frame identity, observation validation, private evidence handling | VideoQ |
| OpenAI/private endpoint transport and compatible-server policy | Existing OpenAI path |

The native paths no longer emulate an OpenAI HTTP endpoint. The old embeddings
bridge and chat fetch bridge are removed. Provider defaults remain the configured
Gemma models; task prefixes and 768-dimensional EmbeddingGemma output are unchanged.
No re-embedding, schema/data migration or production deployment is performed by
this source change. Non-native OpenAI/private endpoint behavior is retained.

Local verification on 2026-12-05 JST: 124 focused model/embedding/vision tests;
API typecheck/lint; Node bundle and Worker dry-run builds. The broader local unit
run passed 4,231 tests with two Python environment failures; both failed cases
passed after installing the supported Python 3.12 worker environment. Worker-native
checks also pass. The npm library itself is used directly; ordinary unit tests
control provider bindings rather than replacing the library.

The opt-in native live suite passed all three scenarios against registry 0.1.3:
normal and streamed RAG/MCP image-tool answers (red circle and blue square), plus
EmbeddingGemma 2 query/two-document inference, numeric usage recording and relevant
vs unrelated cosine ordering. The app path retained 768 dimensions; the library
also passed an explicit 256-dimension call. These probes use synthetic inputs and
an AI-only remote binding config, with no user media, database writes or deployed
Worker changes. They establish transport/pipeline compatibility, not broad lecture
OCR/answer quality or production deployment validation.

A real streamed tool replay failure found during migration was fixed in
[library #10](https://github.com/videoq-jp/langchainjs-cloudflare/pull/10).
The raw native embedding response gap was fixed in
[library #16](https://github.com/videoq-jp/langchainjs-cloudflare/pull/16).
Both fixes were consumed from the published npm artifact; the app no longer
converts a successful raw Response into an object to bypass library decoding.
VideoQ still inspects a cloned embedding response for its stricter vector/order
contract and numeric usage accounting.

The library maps the response format to the Workers AI schema API. VideoQ checks
completed/refused/truncated output and validates terminal JSON independently.
Successful local validation alone does not prove provider-side strict grammar
enforcement; the live probes confirm the actual configured model accepts the
schema/tool workflow.

Roll back by reverting the migration PR and installing its previous lockfile.
There is no stored-data rewrite in the model integration step. Review the full
CI, Worker-native tests and edge/on-prem build results before merging.

## D1 / Vectorize (#1902)

`CloudflareVectorize` uses the actual V2 binding directly. The beta binding cast,
boolean-metadata conversion and metadata ID rewriting bridge are removed. Search
uses `Document.id` as the physical vector ID; metadata cannot override it.

| API difference | VideoQ choice |
| --- | --- |
| Old addVectors always upserts; new default inserts | Set `upsert: true` explicitly with the durable task's existing ID |
| New mutation methods return IDs/void after acknowledgement | Keep the existing durable delivery tasks and readiness checks; `wait: false` does not imply query visibility |
| New optional D1 full-text store | Omit D1 configuration and set `includeD1: false`; scene text stays authoritative in the existing D1 tables |
| New query metadata default is none | Request `returnMetadata: "all"`, `returnValues: false` explicitly |
| Old search requested 50 candidates; npm 0.1.1 silently caps them at 20 | Registry 0.1.2+ includes [library #11](https://github.com/videoq-jp/langchainjs-cloudflare/issues/11); retain 50 before D1 revalidation |
| Old store injected an empty text metadata property | New writes omit it; existing extra metadata remains harmless and is never used for authoritative text |

The owner/video filter and its count/normalized-byte partitioning remain unchanged.
D1 still checks current owner visibility, selected videos, physical vector ID,
revision, dimension and optional embedding fingerprint. The 768/1536 bindings,
leased task concurrency, fingerprint gate, idempotent retry/delete handling and
queryability/completion receipts remain in the application. No vectors are
regenerated, renamed or re-embedded by this change.

### Checkpoint compatibility decision

Retain VideoQ's request-scoped `D1CheckpointSaver` and the existing checkpoint
schema. The generic npm saver cannot safely replace it through configuration.
The integration gap is recorded in [library #14](https://github.com/videoq-jp/langchainjs-cloudflare/issues/14).

| Contract | npm CloudflareD1Saver | Retained VideoQ saver |
| --- | --- | --- |
| Schema | prefix + `_checkpoints`/`_writes`, `checkpoint_ns` | conversation tables with `namespace` and cascading conversation FK |
| Typed serializer storage | base64 TEXT | existing BLOB bytes; no rewrite |
| Thread/namespace | configurable thread/namespace | fixed request thread and validated namespace |
| Access | caller-managed | live conversation lease and expiry predicate in each SQL statement |
| Pending writes | idempotent batches of 50, possibly multiple batches | one receipt-guarded batch, max 128 writes and 1,800,000 encoded bytes |
| Shared LangGraph protocol | typed serializer, reserved write indexes, task ordering, pre-v4 TASKS restoration | same protocol; existing interrupt/resume fixtures retained |

A pre-call authorization check cannot replace an atomic SQL lease fence. Merely
changing tablePrefix would neither preserve the existing namespace/BLOB schema
nor prevent stale workers from writing after a lease change. Conversation owner,
quota, lifecycle and mutation receipts remain VideoQ responsibilities; do not
create a parallel generic checkpoint store for existing threads.

No checkpoint data/schema migration is performed. Rollback restores the previous
code and lockfile, preserving the same scene/vector IDs, checkpoint bytes and
receipts. Library-level mutation polling is not used to replace the app's
revision-aware readiness protocol.

Storage verification: 47 D1 scene search/synchronization tests, 29 retained checkpoint/conversation/interrupt-resume tests, 7 architecture boundary tests, 117 Worker-native tests, API typecheck/lint and edge/Node builds pass. The isolated PostgreSQL Node lifecycle probe also passes startup admission, rebuild/preflight, changed-fingerprint rejection and HTTP health without an AI binding. CI and final combined dependency validation remain required before completion.

## Postgres (#1903)

The baseline app declares `@videoq-jp/langchainjs-postgres: ^0.3.0` and actually
resolves **0.3.0** in the lockfile. Registry 0.3.2 has the same vector/engine source;
its intervening changes are release/runtime maintenance. The app now adopts registry **0.3.3**, including the metadata-decoding
fix in [library #92](https://github.com/videoq-jp/langchainjs-postgres/pull/92).
The installed lockfile tarball URL and SHA-512 integrity match the registry; both
this package and Cloudflare 0.1.3 expose provenance attestations.

| Responsibility | Owner / decision |
| --- | --- |
| Vector SQL, parameterized metadata filters, row-to-Document mapping, distance ordering, vector-index APIs | npm PGEngine / PGVectorStore |
| JSON object/text metadata normalization | Move into the npm integration; remove the app's Pool.query / PoolClient.query monkey patches |
| Allowed owner/video selection, 768/1536 table allowlist, embedding identity/fingerprint admission | VideoQ scene search and embedding contract/schema helpers |
| Snapshot import, single-connection read fence and connection/error cleanup | VideoQ request-scoped repository; retain max-one pool and snapshot rejection behavior |
| Transcript snapshot, title/source freshness and per-video atomic replacement | VideoQ writer transaction with a borrowed/pinned library engine |
| Conversation ownership, course/LTI visibility, structured answers/citations, feedback and sharing | Existing application chat repository; generic PostgresChatMessageHistory is not a replacement |
| LangGraph checkpoint persistence | Separate @langchain/langgraph-checkpoint-postgres integration, retained |

The private transaction engine is still necessary: PGVectorStore acquires and
releases clients through PGEngine.fromPool; the library has no public borrowed
PoolClient constructor with equivalent ownership semantics. VideoQ must use the
same already-locked client for snapshot validation, DELETE, library insertion and
COMMIT/ROLLBACK. Its narrowly scoped proxy prevents a library release from returning
that client before the outer transaction ends; the outer finally releases it.
This is application transaction composition, unlike the removed generic JSON
parsing patches. Do not replace it with a fresh pool or permit per-scene commits.

The app continues using existing migrations/schema admission rather than calling
the library's table initializer against production. Model tables, dimensions,
precomputed vectors and fingerprints stay unchanged. JSONB/JSON metadata written
by the app is an object; malformed/non-object metadata now fails explicitly in
the library rather than being silently rewritten. No existing data is rewritten.

Library verification: 99 unit tests, 21 actual PostgreSQL 17.11/pgvector 0.8.6
integration tests (including a real text JSON driver parser), and packed ESM/CJS
vector CRUD/search/filter/index/chat persistence pass. App full regression/build verification and CI are still running; publication
and registry integrity are verified.

Additional native model boundary checks against registry Cloudflare 0.1.3 confirm HTTP 429 is attempted once and recorded as failed, and both invoke/stream honor a 50 ms synthetic deadline with TimeoutError and an interrupted ledger record. These checks use controlled bindings, not billed inference.
