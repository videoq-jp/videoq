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
