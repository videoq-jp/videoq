# Strict CPU inference runtime checks

The chart pins the unchanged official llama.cpp b12826 image from source
`8e23278c7c36f4429fb237467d50e2935a91e655`. Its Ubuntu 26.04 package inventory
contains APT and libapt-pkg7.0 3.2.1ubuntu0.1, the published Ubuntu fix for
[CVE-2026-109518](https://ubuntu.com/security/CVE-2026-109518).
`runtime-pins.json` records the index, native platform manifests, source, OS and
required fixed package revisions.

The previous APT 2.8.3 runtime exception is retired. Its old policy data is kept
only as a historical regression fixture under `.github/scripts/fixtures/`.
Current CPU promotion accepts no vulnerability exceptions or VEX suppressions.
Whisper CPU continues to use its separate minimal maintained runtime and
`.github/whisper-runtime-pins.json`; the old Ubuntu Whisper APT/header assessments
are not inputs to its current promotion gate.

## Runtime and scan evidence

The native AMD64 and ARM64 jobs run the chart's actual local model identities and
startup arguments. They require health, a normal Japanese chat response, SSE
completion and two distinct, finite, nonzero embedding vectors of 1536 dimensions.
Serving runs without network access, as UID 10001, with read-only root/model
mounts, all capabilities dropped and bounded writable temporary storage. Model
provisioning happens outside the serving process, and every cached or downloaded
model is checked against the chart's immutable SHA256.

The unfiltered Syft and Grype reports remain available. The evaluator binds the
native receipt to the current verifier source, reviewed image/platform/source,
model identities and rendered arguments. It requires the fixed APT package
inventory. Missing evidence, changed confinement, any suppression and
HIGH/CRITICAL/UNKNOWN findings fail. A successful strict check can still contain
lower-severity findings; it is not a claim of zero raw vulnerabilities.

The gate renders default, model-download and pre-provisioned CPU deployments.
Their native entrypoint, local model paths, offline operation, non-root user,
read-only root/model mount and limited temporary storage remain enforced.
The upstream image does not perform initialization in another container or run
extra lifecycle/installer commands. Site overrides require their own review.

```sh
HELM_BIN=/path/to/helm \
LLAMACPP_RUNTIME_RECEIPT=llamacpp-runtime/receipt.json \
node .github/scripts/onprem-upstream-security.cjs \
  upstream-cpu-security.json amd64 upstream-cpu-assessed.json llamacpp
```

PR, merge-queue and selected main checks retain the native receipt, server logs,
SBOM, raw findings and strict result. Daily Operations repeats the checks with
the current vulnerability database. New image pins require native compatibility
checks and signed CPU release acceptance. The NVIDIA vLLM assessments remain
separate; CPU checks do not attest GPU operation, host package management or
upstream builds.
