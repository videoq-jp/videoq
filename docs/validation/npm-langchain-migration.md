# Published LangChain integration migration

Tracking: #1900, #1901, #1902, #1903. This record separates source adoption, regression
verification and deployment. Source/fixture results do not establish deployment health
or broad model-quality performance. The existing main CI/CD remains in force; inspect
its separate runs for release status.

## Workers AI (#1901)

The API imports the registry package `@videoq-jp/langchainjs-cloudflare` (resolution
0.1.3) with the existing LangChain Core/LangGraph peers. The lockfile records the
registry source and integrity; no local source/tarball dependency is used. Workers AI
chat and visual inspection use `ChatCloudflareWorkersAI`; embeddings use
`CloudflareWorkersAIEmbeddings`.

| Responsibility | Owner after migration |
| --- | --- |
| Native model request, tool/message conversion, reasoning replay, SSE decoding | npm library |
| Search/document task prefixes, newline and embedding fingerprint contract | VideoQ |
| Strict output dimension/order/finite/nonzero validation | VideoQ boundary |
| Cost ledger, operation purpose, timeout/caller abort, retry policy | VideoQ |
| Tool-decision/schema separation and search_scenes nullable-selection serving workaround | VideoQ model adapter |
| Image selection, frame identity, observation validation, private evidence handling | VideoQ |
| OpenAI/private endpoint transport and compatible-server policy | Existing OpenAI path |

The native paths no longer emulate an OpenAI HTTP endpoint. The old embeddings bridge
and chat fetch bridge are removed. Provider defaults remain the configured Gemma models;
task prefixes and 768-dimensional EmbeddingGemma output are unchanged. No re-embedding
or schema/data migration is required. Local probes do not deploy Workers; normal main
CI/CD follows its existing protected workflow. Non-native OpenAI/private endpoint
behavior is retained.

Local verification on 2026-12-05 JST: 124 focused model/embedding/vision tests; API
typecheck/lint; Node bundle and Worker dry-run builds. Final combined PostgreSQL/Worker
regression results are recorded below. The npm library itself is used directly; ordinary
unit tests control provider bindings rather than replacing the library.

The opt-in native live suite passed all three scenarios against registry 0.1.3: normal
and streamed RAG/MCP image-tool answers (red circle and blue square), plus
EmbeddingGemma 2 query/two-document inference, numeric usage recording and relevant vs
unrelated cosine ordering. The app path retained 768 dimensions; the library also passed
an explicit 256-dimension call. These probes use synthetic inputs and an AI-only remote
binding config, with no user media, database writes or deployed Worker changes. They
establish transport/pipeline compatibility, not broad lecture OCR/answer quality or
production deployment validation.

A real streamed tool replay failure found during migration was fixed in [library
#10](https://github.com/videoq-jp/langchainjs-cloudflare/pull/10). The raw native
embedding response gap was fixed in [library
#16](https://github.com/videoq-jp/langchainjs-cloudflare/pull/16). Both fixes were
consumed from the published npm artifact; the app no longer converts a successful raw
Response into an object to bypass library decoding. VideoQ still inspects a cloned
embedding response for its stricter vector/order contract and numeric usage accounting.

The library maps the response format to the Workers AI schema API. VideoQ checks
completed/refused/truncated output and validates terminal JSON independently. Successful
local validation alone does not prove provider-side strict grammar enforcement; the live
probes confirm the actual configured model accepts the schema/tool workflow.

Roll back the model integration by restoring its matching source and lockfile, using the
reverse dependency order below if the storage/Postgres steps are also applied. There is
no stored-data rewrite in the model integration step.

## D1 / Vectorize (#1902)

`CloudflareVectorize` uses the actual V2 binding directly. The beta binding cast,
boolean-metadata conversion and metadata ID rewriting bridge are removed. Search uses
`Document.id` as the physical vector ID; metadata cannot override it.

| API difference | VideoQ choice |
| --- | --- |
| Old addVectors always upserts; new default inserts | Set `upsert: true` explicitly with the durable task's existing ID |
| New mutation methods return IDs/void after acknowledgement | Keep the existing durable delivery tasks and readiness checks; `wait: false` does not imply query visibility |
| New optional D1 full-text store | Omit D1 configuration and set `includeD1: false`; scene text stays authoritative in the existing D1 tables |
| New query metadata default is none | Request `returnMetadata: "all"`, `returnValues: false` explicitly |
| Old search requested 50 candidates; npm 0.1.1 silently caps them at 20 | Registry 0.1.2+ includes [library #11](https://github.com/videoq-jp/langchainjs-cloudflare/issues/11); retain 50 before D1 revalidation |
| Old store injected an empty text metadata property | New writes omit it; existing extra metadata remains harmless and is never used for authoritative text |

The owner/video filter and its count/normalized-byte partitioning remain unchanged. D1
still checks current owner visibility, selected videos, physical vector ID, revision,
dimension and optional embedding fingerprint. The 768/1536 bindings, leased task
concurrency, fingerprint gate, idempotent retry/delete handling and
queryability/completion receipts remain in the application. No vectors are regenerated,
renamed or re-embedded by this change.

### Checkpoint compatibility decision

Retain VideoQ's request-scoped `D1CheckpointSaver` and the existing checkpoint schema.
The generic npm saver cannot safely replace it through configuration. The integration
gap is recorded in [library
#14](https://github.com/videoq-jp/langchainjs-cloudflare/issues/14).

| Contract | npm CloudflareD1Saver | Retained VideoQ saver |
| --- | --- | --- |
| Schema | prefix + `_checkpoints`/`_writes`, `checkpoint_ns` | conversation tables with `namespace` and cascading conversation FK |
| Typed serializer storage | base64 TEXT | existing BLOB bytes; no rewrite |
| Thread/namespace | configurable thread/namespace | fixed request thread and validated namespace |
| Access | caller-managed | live conversation lease and expiry predicate in each SQL statement |
| Pending writes | idempotent batches of 50, possibly multiple batches | one receipt-guarded batch, max 128 writes and 1,800,000 encoded bytes |
| Shared LangGraph protocol | typed serializer, reserved write indexes, task ordering, pre-v4 TASKS restoration | same protocol; existing interrupt/resume fixtures retained |

A pre-call authorization check cannot replace an atomic SQL lease fence. Merely changing
tablePrefix would neither preserve the existing namespace/BLOB schema nor prevent stale
workers from writing after a lease change. Conversation owner, quota, lifecycle and
mutation receipts remain VideoQ responsibilities; do not create a parallel generic
checkpoint store for existing threads.

No checkpoint data/schema migration is performed. Rollback restores the previous code
and lockfile, preserving the same scene/vector IDs, checkpoint bytes and receipts.
Library-level mutation polling is not used to replace the app's revision-aware readiness
protocol.

Storage verification includes 47 D1 scene search/synchronization tests, 29
checkpoint/conversation/interrupt-resume tests and 7 architecture boundary tests. Final
combined dependency and Worker results are recorded below.

## Postgres (#1903)

The baseline app declares `@videoq-jp/langchainjs-postgres: ^0.3.0` and actually
resolves **0.3.0** in the lockfile. Registry 0.3.2 has the same vector/engine source;
its intervening changes are release/runtime maintenance. The app now adopts registry
**0.3.3**, including the metadata-decoding fix in [library
#92](https://github.com/videoq-jp/langchainjs-postgres/pull/92). The installed lockfile
tarball URL and SHA-512 integrity match the registry; both this package and Cloudflare
0.1.3 expose provenance attestations.

| Responsibility | Owner / decision |
| --- | --- |
| Vector SQL, parameterized metadata filters, row-to-Document mapping, distance ordering, vector-index APIs | npm PGEngine / PGVectorStore |
| JSON object/text metadata normalization | Move into the npm integration; remove the app's Pool.query / PoolClient.query monkey patches |
| Allowed owner/video selection, 768/1536 table allowlist, embedding identity/fingerprint admission | VideoQ scene search and embedding contract/schema helpers |
| Snapshot import, single-connection read fence and connection/error cleanup | VideoQ request-scoped repository; retain max-one pool and snapshot rejection behavior |
| Transcript snapshot, title/source freshness and per-video atomic replacement | VideoQ writer transaction with a borrowed/pinned library engine |
| Conversation ownership, course/LTI visibility, structured answers/citations, feedback and sharing | Existing application chat repository; generic PostgresChatMessageHistory is not a replacement |
| LangGraph checkpoint persistence | Separate @langchain/langgraph-checkpoint-postgres integration, retained |

The private transaction engine is still necessary: PGVectorStore acquires and releases
clients through PGEngine.fromPool; the library has no public borrowed PoolClient
constructor with equivalent ownership semantics. VideoQ must use the same already-locked
client for snapshot validation, DELETE, library insertion and COMMIT/ROLLBACK. Its
narrowly scoped proxy prevents a library release from returning that client before the
outer transaction ends; the outer finally releases it. This is application transaction
composition, unlike the removed generic JSON parsing patches. Do not replace it with a
fresh pool or permit per-scene commits.

The app continues using existing migrations/schema admission rather than calling the
library's table initializer against production. Model tables, dimensions, precomputed
vectors and fingerprints stay unchanged. JSONB/JSON metadata written by the app is an
object; malformed/non-object metadata now fails explicitly in the library rather than
being silently rewritten. No existing data is rewritten.

Library verification: 99 unit tests, 21 actual PostgreSQL 17.11/pgvector 0.8.6
integration tests (including a real text JSON driver parser), and packed ESM/CJS vector
CRUD/search/filter/index/chat persistence pass. App combined regression, build and
registry integrity results follow.

Additional native model boundary checks against registry Cloudflare 0.1.3 confirm HTTP
429 is attempted once and recorded as failed, and both invoke/stream honor a 50 ms
synthetic deadline with TimeoutError and an interrupted ledger record. These checks use
controlled bindings, not billed inference.

 ## Combined verification and reproduction

The final local source uses Cloudflare **0.1.3**, Postgres **0.3.3**, LangChain Core
**1.5.1** and LangGraph checkpoint **1.2.3**. Both integration packages resolve to the
public npm registry tarballs with matching SHA-512 integrity and provenance
attestations. The production dependency entries contain no file/link/tarball or GitHub
source substitution. The old `@langchain/cloudflare` dependency/imports, native fetch
bridges and pg metadata query-method patches are removed.

| Verification scope | Evidence |
| --- | --- |
| Full API unit/integration with all four DB settings enabled | 508 files / 5,763 tests passed; 22 optional suites / 140 cases skipped |
| Worker-native runtime | 17 files / 119 tests passed |
| Native model/tool/image/embedding inference | Three synthetic live scenarios against registry Cloudflare 0.1.3, described above |
| Types, lint and runtime builds | API typecheck/lint, Node bundle and Wrangler dry-run build passed |
| On-prem Node admission/lifecycle | Dedicated PostgreSQL startup rejection, paused rebuild/preflight, changed fingerprint rejection and compatible HTTP health passed without an AI binding |
| CI/production images | Track exact source checks and image validation in [model PR #1904](https://github.com/videoq-jp/videoq/pull/1904), [storage PR #1906](https://github.com/videoq-jp/videoq/pull/1906) and [Postgres PR #1907](https://github.com/videoq-jp/videoq/pull/1907) |

The original final combined [PR #1907 CI
run](https://github.com/videoq-jp/videoq/actions/runs/47420696024) passed against head
`dfa0db0ceed4e4c0002589d1316d7ec132d08689`: 514 API files / 5,782 tests passed (16
optional files / 121 cases skipped), 119 Worker-runtime tests and 10 SQS tests. Its Node
admission/lifecycle probe, production on-prem image builds and selected image security
checks also passed. The ownership gate exercised baseline/recovery and deliberate
bypass/ignored-result variants; detected failures in those negative controls are
expected. These are original PR results; protected Merge Queue runs separately validate
each stage against the main branch before merging.

### Final main integration audit

All three functional PRs merged through the protected queue:

| Stage | Main merge commit | Successful queue CI |
| --- | --- | --- |
| Workers AI, #1904 | `5ab4bd62f0bff956abda9fa44de4fced1f94ab87` | [47424959718](https://github.com/videoq-jp/videoq/actions/runs/47424959718) |
| D1/Vectorize, #1906 | `20689338edfe5cf4783ea632b4a223027a11759c` | [47431175666](https://github.com/videoq-jp/videoq/actions/runs/47431175666) |
| Postgres, #1907 | `718e562dd50cf1ed67559a2cde51f368b9e514a1` | [47443601277](https://github.com/videoq-jp/videoq/actions/runs/47443601277) |

At the final merge, all 22 migration paths in fetched main matched the locally
validated source head `dfa0db0ceed4e4c0002589d1316d7ec132d08689`. The only additional
paths came from the separately merged MCP tag feature #1899; those changes were
retained. The final integrated queue CI passed **515 API files / 5,789 tests**
(16 optional files / 121 skipped cases), **119 Worker-runtime tests** and **10 SQS
tests**, as well as the Node admission/lifecycle probe, ownership negative controls
and on-prem image validation. The additional API cases reflect the intervening
feature; they do not replace the migration-specific positive/foreign-owner,
transaction and checkpoint evidence above.

The audited main manifest and lockfile resolve public Cloudflare 0.1.3 / Postgres
0.3.3 and match the registry artifacts used for the clean install/signature and
consumer smoke checks below. The old Cloudflare package, native protocol bridges
and PostgreSQL metadata query patches are absent. The scoped D1 saver, pinned
Postgres transaction and other application responsibilities remain as documented.
This final audit adds documentation only; deployed health remains a separate CI/CD
and environment observation.

The real-DB suite covers owner/selection rejection and normal search, both vector
profiles, atomic transcript replacement, rollback after later insert failure, concurrent
readers retaining the old committed index, stale transcript rejection, read-snapshot
connection fences and checkpoint resume. Relevant contracts are in
`test/persistence/transcript-index.postgres.integration.test.ts`,
`scene-search.postgres.integration.test.ts`,
`read-snapshot-search.postgres.integration.test.ts`,
`checkpoint.postgres.integration.test.ts` and the corresponding D1 suites. Do not count
empty/failed results as successful retrieval or persistence evidence.

For reproduction, use a disposable PostgreSQL 17 instance with pgvector. Set its
server timezone and the test process timezone to UTC, and provide all four
`PERSISTENCE_TEST_DATABASE_URL`, `QUOTA_TEST_DATABASE_URL`,
`EMBEDDING_TEST_DATABASE_URL` and `LMS_TEST_DATABASE_URL` settings. The login-fence
CLI fixture requires a nonempty synthetic password in its URL even if the local
server uses trust authentication. Use the supported Worker Python environment:

```sh
npm ci --ignore-scripts
uv sync --project apps/worker --locked --extra dev
TZ=UTC npm run test:unit --workspace @videoq/api -- --maxWorkers=2 --testTimeout=30000
npm run test:workers --workspace @videoq/api
npm run typecheck --workspace @videoq/api
npm run lint --workspace @videoq/api
npm run build:node --workspace @videoq/api
npm exec --workspace @videoq/api -- wrangler deploy --dry-run
```

The longer local test harness timeout accommodates compilation/isolated fixtures;
application timeout/cancellation behavior is tested separately and is unchanged. Opt-in
live/browser/SQS cases must be evaluated using their own fixtures and CI settings; the
local skipped count is not a claim that those cases executed. No production models,
dimensions, task prefixes, fingerprints, schema or stored checkpoint representations are
changed. Rollback restores the matching source and lockfile together; it does not
require a data rewrite or re-embedding.

A separate synthetic native subtitle-retrieval probe also passed normal and streamed RAG
with MCP search execution, nonempty retrieved contexts, valid source citations and
usage. The trusted initial-search planner may execute the MCP tool before the answer
model; a redundant model-emitted function call is not required. These probes used fixed
scene fixtures and no user data.

### Adoption order

Integrate the source in dependency order, retaining each stage's manifest and
lockfile: **#1904 (Workers AI), #1906 (Vectorize), #1907 (Postgres)**. Each stage
must pass the existing PR and protected Merge Queue checks before entering main.
The later stages import or inherit the preceding stage; do not release an
independently copied adapter without its package dependency.

For an edge release, follow the existing [Workers AI deployment procedure](../operations/workers-ai-answers.md#deployment-and-rollback)
and resource/state preflight so the existing AI, D1 and Vectorize bindings and
traffic targets remain intact. For an on-prem release, use the validated Node
bundle/images with the existing PostgreSQL/pgvector configuration; no Cloudflare
binding is required. Keep the existing model, task prefixes, dimensions and
fingerprints for both environments.

Validate health/readiness and the positive/foreign-owner search, indexing,
stream/tool/schema and checkpoint-resume fixtures on the release candidate. A
subsequent deployed environment requires its own health and synthetic pipeline
checks; the source/CI results recorded here do not claim those checks occurred
against a new production deployment. No schema migration or bulk re-embedding is
part of this package adoption.

### Rollback order

For the complete migration, revert the applied functional PRs in reverse dependency
order: **#1907, then #1906, then #1904**. For a partial rollout, reverse only the
applied subset. Keep each PR's implementation, dependency manifest and lockfile changes
together; reverting the model package addition first while the Vectorize adapter still
imports it would leave an invalid installation.

Run the registry install, types/builds and positive/foreign-owner search plus
checkpoint-resume checks on the rollback candidate before using it as a release. The
same model identities, vector IDs/dimensions/fingerprints and checkpoint representations
are retained, so rollback does not call for copying tables, changing namespaces,
regenerating vectors or restoring a different serializer.

 A separate clean API/TRPC workspace install from the final lockfile succeeded. `npm
audit signatures` verified 599 registry signatures and 223 attestations in that
installed dependency scope. A public-package smoke check then read actual Postgres JSON
metadata through a text-returning driver, returned one owned match and zero
foreign-owner matches, and decoded a controlled native raw embedding Response through
the installed Cloudflare package.

D1 persistence fixtures execute in the Worker test environment; Vectorize service
results are controlled V2 fixtures with official binding types and Worker/RPC boundary
coverage. No paid live Vectorize index was created or mutated for this migration. The
native AI probes are actual billed service calls with synthetic inputs. These scopes are
kept separate in the verification claims.
