# Pinned native CPU runtime

The inference chart pins the official llama.cpp b12826 multi-platform image and
its source revision. `security/runtime-pins.json` binds the reviewed index,
AMD64/ARM64 manifests, source, OS and fixed APT package versions. Ubuntu identifies
APT 3.2.1ubuntu0.1 as the fix for
[CVE-2026-109518](https://ubuntu.com/security/CVE-2026-109518) on Ubuntu 26.04.

Both native CI runners must load the chart's checksum-pinned Qwen3 chat and
1536-dimensional embedding models with the actual rendered startup arguments.
The probe checks health, a normal Japanese answer, SSE completion and two finite,
nonzero, distinct embedding vectors. Serving runs without network access, as UID
10001, with a read-only root and model mount, no capabilities and a bounded tmpfs.
Model downloading happens outside the serving container. The chart's startup
probe determines the readiness budget.

The scanner retains its unfiltered Syft/Grype evidence. The strict evaluator
requires the fixed OS packages, the same immutable image/source/platform and a
native receipt from the current verifier source, with exact model identities and
rendered arguments. Missing proof, changed confinement, suppressed findings and
any HIGH/CRITICAL/UNKNOWN finding fail. Lower-severity findings remain visible;
this is not a claim of zero vulnerabilities or broad model-quality evaluation.
The former APT runtime exception is retired. Its old data exists only as a
historical regression fixture under `.github/scripts/fixtures/`.

For a local native check, install the repository's Node dependencies, pinned Helm
and Docker, then run from the repository root with a fresh receipt path:

```sh
python3 apps/inference/llamacpp/verify_runtime.py \
  --image ghcr.io/videoq-jp/videoq-llamacpp-candidate@sha256:70d163d9eecc768b833632702a91402bad82633cea43065cd9434ec395336241 \
  --architecture arm64 --model-cache /tmp/videoq-llamacpp-models \
  --receipt /tmp/videoq-llamacpp-native/receipt.json
```

Use `amd64` on a native AMD64 Docker host. Cross-architecture emulation cannot
produce an accepted native receipt. Existing cached weights are hashed again on
every run; a corrupt cache is rejected rather than silently accepted.
