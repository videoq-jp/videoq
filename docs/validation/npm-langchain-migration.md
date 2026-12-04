# Published LangChain integration migration

Tracking: #1900, #1901, #1902, #1903. This record distinguishes implemented work
from deployment verification; it is not a claim that the migration is complete.

## Workers AI (#1901)

The API imports the registry package `@videoq-jp/langchainjs-cloudflare` (initial
resolution 0.1.1) with the existing LangChain Core/LangGraph peers. The lockfile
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

Local evidence so far: existing native embeddings/authenticated ingestion tests,
chat/tool/schema/usage/stream/cancellation tests, visual inspection tests (including
native npm model use) and API TypeScript checking. The library itself is not
mocked; provider bindings are controlled fixtures. Live paid model-quality checks
and production validation must be recorded separately before claiming them.

Roll back by reverting the migration PR and installing its previous lockfile.
There is no stored-data rewrite in the model integration step. Review the full
CI, Worker-native tests and edge/on-prem build results before merging.
