# vLLM package runtime candidate inputs

## Prepared-model serving path (local boundary checks only)

The model controller now has an optional two-phase path for the GPU acceptance
machine. Provision the three pinned snapshots with the reviewed provisioner
outside the serving container first. In that setup environment, stage their
complete byte inventory:

```sh
python3 .github/scripts/vllm-model-smoke.py --profile /stage/baseline.json \
  --stage-model-inventory /stage/model-inventory.json
```

This command only reads already prepared `/models` snapshots and writes a new
inventory; it performs no download or inference. It validates the provisioner
markers, exact file lists, regular model files and their SHA256 values. It rejects
symlinks and unsafe paths. The marker/byte inventory does not authenticate a
remote model by itself: retain the pinned provisioner's acquisition evidence.

Bind those same snapshots and the inventory read-only for both baseline and
candidate. Start the controller inside the separately verified GPU container as
UID/GID10001, with a read-only rootfs, empty capabilities, no-new-privileges and
seccomp filtering. Give only its scratch/report locations appropriate writable
mounts. Use `--prepared-model-inventory /stage/model-inventory.json` together
with the existing `--profile`, `--node`, `--client`, `--fixture`, and `--report`
arguments. The controller checks `/proc/self/status` and actual Linux mount
flags, including nested model-cache mounts and all model files, before serving.
It rehashes the staged bytes, requires all three roles and inherits the verified
identity for its subprocesses. It never downloads, chmods or tries to set groups
in this mode. Root, writable caches, changed bytes and incomplete role selections
fail before an engine is started; empty role sets no longer report success.

All 54 local unit controls passed on Python3.12, using synthetic model bytes and
process/mount fixtures, not a GPU or a real constrained container. The outer
GPU container/staging orchestration, candidate signature/OCI binding, hardware,
strict CLI and all three real-model runs are still unexecuted. The GPU plan
keeps `executableHarnessProfile=false`; no paid resource or adoption PR was
created. CPU run `47540954249` qualifies its exact earlier source `3b6ffd80`
only and does not validate this new controller. Default setup behavior remains
available, but it cannot supply this prepared path's read-only process evidence.

## Current primary-source refresh (2026-12-06)

CPU-only run `47537500292`, source `52f46680`, failed its primary-source
freshness gate. Its unsuppressed scan retained 30 Critical and 365 High
findings, all on `linux-libc-dev 6.8.0-151.151`; ignored findings remained zero.
This is a failed workflow, despite successful native import/audio and CPU
crypto/ABI checks. Strict CLI and real-model GPU acceptance remain pending.

The reviewed CVE list is now pinned to
`e07d1334290a6a1e09feffe63315764fe44b2ba8`: 197 new IDs and six changed
existing records, for 395 total. The six existing updates change version/CPE
ranges, references and dates; affected program files are unchanged. All 395
records identify kernel implementation/internal files or documentation, with
no exported UAPI mapping. The exact candidate inventory still verifies 988
headers and two documentation files, their bytes/metadata and absence of
known kernel objects/packages. This conclusion covers that container package
only, with no host-kernel or GPU safety claim. No scanner ignore, production
policy, expiry or runtime package was changed. Earlier 198-record evidence
below is historical and does not replace the new scan or current-source gate.

The source refresh was checked against the retained native artifact locally;
the changed source still requires a fresh workflow. It neither publishes an
image nor qualifies production adoption. `provenance/review-refresh-20261206.json`
records the source and artifact bindings.

## Preparing paired GPU controller settings

`gpu_profiles.py` compiles the pinned GPU plan into the existing controller's
`image` / `models` schema. Pass a real, independently signed and verified
candidate digest in `ghcr.io/videoq-jp/videoq-vllm-package-candidate` and an
absent absolute output directory. The compiler performs no network access,
image publication, provisioning or model execution. It checks the complete
plan hash and 13 source hashes, retains all three canonical model roles and
changes only their host argument to loopback. Baseline and candidate receive
identical model settings. Source or plan drift requires an explicit review.

The output receipt always says `profiles-generated-not-executed` and leaves
signature, OCI binding, hardware, strict probe and real-model verification
false. `executableHarnessProfile` remains false: these settings do not enforce
the outer container's privilege/rootfs/model-mount constraints. The existing
controller still provisions models and changes their permissions before
serving; a separate provisioning path and constrained serving orchestration
are required before executing this comparison. Model, Node/client, fixture and
audio staging, candidate publication, OCI binding and native NVIDIA hardware
remain required. Unit-test candidate digests are synthetic fixtures and must
never be entered as real qualification evidence.

Run the preparation boundary tests with
`python3 -m unittest discover -s apps/inference/vllm/security/package-runtime -p 'test_*.py'`.
On 2026-12-06, all 46 local tests passed, including three profile/compiler
failure-control tests. No GPU was started and no qualification claim follows.

These inputs prepare issue #1806. They are **not adopted** by any chart, runtime
policy or publisher. Native CPU evidence exists, but the raw final-image scan
still retains findings and GPU execution is unverified. The current production profile remains on its existing image and
assessment until a replacement is qualified and delivered.

Native CPU-only [run 46242744447](https://github.com/videoq-jp/videoq/actions/runs/46242744447)
at source `3e3597a96d92eed4f9f2080175378a9f669c994d` completed the offline
build, whole-filesystem comparison, unsuppressed scan, exact header-package
binding, current primary-CVE verification, audio imports and package/crypto/DNS
checks. Its 214-file artifact `15303287402` was independently downloaded and
verified (ZIP SHA256 `3bae69823ae4734f48ef421ced8400779ebca39338602fadf4588ffb522ac7d4`).
The resulting config was
`sha256:e5f9f57db688588fef253a4f5c15d493f4fc4fc23dfc81a45b64b501a794e891`.
The explicit result remains `cpu-checks-passed-gpu-cli-pending` with
`cliCheckSatisfied=false`; this is not runtime qualification. Evidence belongs
to that exact source and does not automatically qualify a rebased source.
No NVIDIA GPU or cloud GPU account is available. No account or paid resource
has been created, and the GPU acceptance plan remains unexecuted.

The proposed base keeps vLLM 0.33.0 and its exact immutable AMD64 image/source.
`inputs.json` records the 15 installed Ubuntu package replacements from the
2026-11-29 00:00 UTC snapshot, the dnspython 2.9.2 wheel, the four directories
already masked by canonical serving profiles, and the original SHA256 values
of 27 affected native binaries in those directories. It does not authorize
removing other files or reducing the canonical model/codec features.

Input verification completed:

- A fixed APT client in a digest-pinned native ARM64 Ubuntu helper queried only
  Noble AMD64 metadata over HTTPS, with signature checking enabled. No AMD64
  package was executed or installed during this preparation.
- Three original `InRelease` signatures were independently verified using GPGv
  and the pinned Ubuntu archive keyring. Their full signed text is retained in
  `provenance/`. Six decompressed package indexes match the SHA256 and length in
  those signed releases. Compressed index URLs/hashes are also retained.
- Each of the 15 downloaded package payloads matches a record in the authenticated
  index, including its package/version/architecture, filename, size and SHA256.
  The dnspython wheel download also matches its pinned PyPI SHA256.
- Original-image data came from artifact 15296975225 in CI46226565224. Its archive
  SHA256 and every extracted file were independently verified. The SBOM config
  bytes match its config digest and the reviewed AMD64 manifest digest.

The kernel headers require further review. A case-sensitive comparison of the
new Debian data.tar members against the original package inventory finds 14
changed header files and no additions/removals. The initial comparison used the original authenticated dpkg MD5 inventory.
`provenance/header-byte-comparison.json` additionally compares actual baseline
SHA256 values from native CI artifact 15296975225 against the authenticated
candidate Deb data.tar member bytes: all 988 regular headers are accounted for,
with the same 14 changes and no additions/removals. The report binds the baseline
inventory/archive and candidate tar hashes. This is a byte comparison, not an
ABI or GPU execution proof.
DMA, IOMMU and RDMA headers are among the changes. Do not classify the update
as GPU-unaffected from this inventory alone or claim that it patches the host
kernel. Compare Linux paths inside a case-sensitive filesystem or archive;
extracting them through a case-insensitive host filesystem loses distinct names.

The offline, hash-checked package installation, controlled native-file removal,
whole-filesystem fingerprints and CPU checks below are implemented. Before
adoption, verify the final source/image, complete strict native AMD64 CLI and
real-model GPU checks, and retain the unsuppressed final-image scan. Review
actual GPU impact and test representative hardware when affected. Owned-image
provenance, signing, anonymous retrieval, normal main/Operations and on-premises
acceptance are still required. No paid GPU has been started.

References: [Ubuntu snapshots](https://snapshot.ubuntu.com/),
[APT advisory](https://ubuntu.com/security/CVE-2026-109518).

## Offline payload preparation

Run `python3 fetch.py --output /an/absent/directory` from this directory using
Python with a working HTTPS trust store. The fetcher bounds each transfer to its
pinned size, verifies every SHA256, and publishes the directory only after all
16 payloads pass. An existing output is refused. Run
`python3 fetch.py --verify-only --output /the/prepared/directory` immediately
before an offline image build; this rejects missing, altered and symlinked
payload files. This verifies reviewed payload pins, not a fresh archive-signature
chain. The retained signed-index provenance above supplies that separate chain.
No package is installed by this command. Failure controls are exercised with
`python3 -m unittest discover -s . -p test_fetch.py`.

## Offline image recipe (native AMD64 CPU evidence above)

The Dockerfile expects a build context with `Dockerfile`, `apply.py`, `fetch.py`, `filesystem.py`,
`inputs.json`, and the verified `payloads/` directory. Build it with BuildKit on
native AMD64 using `docker buildx build --platform linux/amd64 --network=none`.
The RUN step also enforces network isolation; payloads are read-only bind mounts
and are not committed into the final layer. The inherited upstream user and
entrypoint are retained. Native application uses Python 3.12; local unit controls
require Python 3.11 or newer.

The applier first checks original package versions, Deb control metadata, wheel
version, all pinned native binary hashes and removal boundaries. It then runs
only offline `dpkg --install` and `pip --no-index --no-deps --no-compile`, and
removes contents of the four already-masked directories. Unexpected changes to
other Debian package versions, failed dpkg audit, target-version mismatches or
changes in measured vLLM/Torch/NVIDIA/Triton/CUDA engine trees fail the build.
The receipt reports the measured scope. The latest recipe additionally compares
the build root before/after; this is not an ABI/GPU proof. Header, full-image scan and actual-runtime qualification remain
required before this recipe can replace the serving image. Preflight controls
also reject directory symlinks, escaping binary symlinks and altered originals,
and exercise restoration of the original binary after a rejected mutation.

The manual candidate job also runs `probe.py` under the canonical audio overlay,
non-root/read-only/network-none constraints. It checks exact target versions,
SHA/HMAC/PBKDF2 known vectors, the system CA store, a certificate- and hostname-
verified loopback TLS handshake, dnspython wire parsing/rejection, native
OpenSSL/APT/GPG commands, and vLLM CLI help. These checks exercise CPU package
compatibility only and are not GPU qualification or FIPS certification.

The latest root comparison measures regular file bytes, permissions, uid/gid,
directory metadata and symlink targets without following symlinks. Only exact
old/new Debian payload paths and target dpkg metadata, explicit maintenance
logs/linker caches, the dnspython namespace and the four existing codec masks
may change. Other mutations fail the build. BuildKit's virtual mounts are
excluded; `/tmp` and `/run` are explicit tmpfs mounts so excluded scratch files
cannot enter the committed layer. Both complete inventories, declared changes
and exclusions are saved in `/opt/videoq-package-runtime-files.json`, and its
SHA256 is bound by the application receipt. The two generated evidence JSON
files are written after the comparison and identified as such. Negative controls
cover unrelated mutations, restoration, prefix boundaries, symlinks, permissions
and hidden filenames. The native CPU run above measured 683 allowlisted changes
and zero undeclared changes; 28,594 engine-tree entries were unchanged. GPU and
final published-image qualification remain pending.

## Remaining kernel-package findings (review inputs only)

The first native candidate scan retains 198 High/Critical matches, all on
`linux-libc-dev 6.8.0-151.151`; ignored and modified findings are both zero.
`provenance/kernel-cna-review-inputs.json` records all 198 exact CVE IDs,
primary Linux CNA URLs at a fixed CVE-list commit, raw-record SHA256 values,
and affected program-file paths. This is not an assessment allowlist and is
not consumed by the production policy. No listed path is an exported UAPI
header path mapped into this candidate's 988 regular packaged headers.
Kernel-internal `include/linux/...` and exported `include/uapi/linux/...`
are different namespaces even when a basename matches. Kconfig and ARM64
errata documentation in two records are retained explicitly rather than
silently discarded as non-C source. Final-image package/file inventory,
absence of kernel binaries/modules and affected implementation code,
canonical runtime binding and GPU-impact work remain required. This does
not assess or patch a host kernel, GPU driver or customer cluster.

Primary-source inputs can be checked independently with Python3.11+:
`python3 verify_kernel_sources.py --inputs provenance/kernel-cna-review-inputs.json
--records /directory/of/pinned/CVE-records --raw-scan /candidate/security.json.grype.json`
(join the command onto one line). The record directory contains each exact
`CVE-....json` downloaded from its pinned `source` URL. Every record's SHA256,
CVE ID, published state, Linux CNA identity, affected product and program-file
set must match. The full raw High/Critical/Unknown set must be covered exactly;
missing/duplicate/unreviewed IDs fail. The verifier distinguishes internal and
exported headers and rejects unreviewed UAPI architecture mappings. Its output
explicitly does not provide runtime, host-kernel or GPU clearance. The 198
retained primary records passed this source-only check; image qualification is
still pending. Failure/recovery and namespace controls are part of the unit suite.

## GPU acceptance preparation (not executed)

`provenance/gpu-acceptance-plan.json` records the canonical default
`gpt-oss-embeddinggemma` Helm render after the existing workload verifier passes.
It retains exact model revisions, engine arguments/environments, security and
mount settings, and source hashes for the chart, provisioner and existing real
model/client harnesses. The planned comparison uses all three production model
roles sequentially on one NVIDIA GPU, with the same inputs for baseline and
candidate. It is not evidence for three concurrent Pods, capacity, shared-GPU
profiles or a complete customer deployment. The plan has no candidate image and
is deliberately not directly consumable as an executable harness profile.

Before any hardware run, bind a signed immutable candidate image to its receipts,
choose compatible available hardware/driver and costs, and enforce the runner
identity and serving model-cache/rootfs constraints noted in the plan. No GPU
has been allocated and no model has been downloaded for this plan. A missing
GPU, model-access failure or setup failure cannot count as successful acceptance.

The read-only check in `provenance/gpu-model-access-preflight.json` observed the
three exact model revisions via the public provider API, matched their commit
SHA, and received HTTP200 for an anonymous HEAD of one safetensors member per
model. Provider metadata reported `gated=false` and `private=false` at the recorded
time. No weights were downloaded, no license was accepted and no token/GPU was
used. This is a dated access preflight, not complete snapshot integrity, future
availability or inference acceptance; actual model setup must still verify all
pinned bytes before paid runtime checks.

## CPU CLI diagnostic and required GPU completion

Native CPU-only run46236503655 failed at CLI help after the file comparison,
scan and audio/import checks. Its original checker omitted child stderr; the
checker now retains completed checks and bounded stdout/stderr on failure.
Independent baseline run46239218118 reproduces the stop on the exact upstream
image with the same constraints: device inference fails without a visible GPU.
The pinned image/config, source and full error are retained in
`provenance/upstream-cli-cpu-baseline.json`.

The CPU candidate job invokes `probe.py --cpu-only`. It still attempts CLI help.
Only that exact device-inference error, with zero visible CUDA devices, yields
`status=cpu-checks-passed-gpu-cli-pending`, `cliCheckSatisfied=false`, and an
explicit unmet `vllmCli` check. Every other CLI error fails. This partial CPU
result is not runtime/GPU qualification. Default strict invocation never defers
CLI failures, even if the GPU is missing. The GPU plan requires strict success
and all real-model checks on actual hardware before adoption. `--cli-only` is a
separate diagnostic mode and cannot be combined with `--cpu-only`.

## Exact exported-header evidence and current primary sources

`provenance/kernel-package-files.json` pins all 990 regular files from the
signed-snapshot `linux-libc-dev` Deb: 988 non-executable exported headers and two
documentation files. `verify_header_package.py` binds these bytes and metadata
to the actual image configuration, SBOM, application receipt and filesystem
inventory. Missing, extra, changed or executable package files, known kernel
objects/packages and affected exported-UAPI source paths fail this check.

The candidate workflow downloads all reviewed CVE records from the current
CVEProject main revision before checking their reviewed hashes and the exact raw
High/Critical/Unknown finding set. A changed primary record or new finding
requires review; an existing offline cache cannot count as a fresh check. Raw
records and retrieval metadata are retained with the candidate evidence.

The CI source-verification step supplies its existing read-only `github.token`
as `GH_TOKEN` to avoid the public revision API's anonymous rate limit. The
fetcher sends it only to the fixed GitHub revision API URL, never to raw CVE
downloads, containers or retained metadata. Redirects and API errors fail;
there is no stale-cache or anonymous fallback after an authenticated error.
No additional workflow permission or repository secret is required.

This is evidence about one candidate header package. It neither suppresses the
raw findings nor changes production policy, and provides no host-kernel,
registry-signature or GPU clearance. Actual GPU acceptance remains required.
