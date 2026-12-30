## 2026-12-25 upgrade to v0.35.0 (#1806)

VideoQ now uses the unmodified `vllm/vllm-openai` **v0.35.0** Linux amd64 image
(`sha256:2bc6605febd23ee04e059289f098f85346c403fb43c674df16279ed1aeb7d9ff`,
tag commit `4cc0dd4cb95e7cbe783e2532778520cfda95b914`). The update removes, rather
than assesses, vllm CVE-2026-145037 (`/v1/systemone`, fixed in 0.34.0 by #64503),
vllm CVE-2026-151508 (Model Runner V1 removed in 0.34.0) and transformers
GHSA-p9cj-vqc4-6qf6 (not reported in the new image). The base image's dnspython is
now 2.9.2, so the old dnspython overlay waiver is gone.

Image changes that affect this review (release notes for v0.34.0 and v0.35.0):

| Change | Effect here |
|---|---|
| Python 3.14 in official images (#68457) | Native masks, probes and workflows use `/usr/local/lib/python3.14/dist-packages`. scipy uses the cp314 wheel; PyAV, soxr (abi3), soundfile and dnspython wheels are unchanged |
| linux-libc-dev 6.8.0-155.155 | All 682 kernel findings are reviewed against the new header inventory (44 published after 12/24 were added on 2026-12-26 with operator approval) |
| PyNvVideoCodec FFmpeg 9.0.1, OpenCV FFmpeg 9.0.2 | 11 new masked native paths; absolute loads are denied by the runtime probe |
| urllib3 1.26.13 in the image | The audio overlay adds hash-locked urllib3 2.8.0; the probe proves urllib3 and requests import it |
| Extensible KV cache by default, block size 64 | No argument change; GPU co-residency must be re-verified (`docs/verification/vllm-0.35-gpu-acceptance-procedure.md`) |
| Six reviewed speech/audio source files changed | Diffs reviewed (no new network or file input path; torchcodec stays masked so decoding still uses soundfile then guarded PyAV); new hashes pinned |

Earlier per-date reviews were bound to the v0.33.0 image and are removed; git
history keeps them. Two consolidated reviews replace them:

- `kernel-v0.35.0-review.json`: 715 exact CVEProject records (commit
  `a9ef33099a63847a08cec159098860778d4a3136`), the 990-file header inventory, and
  for 14 internal headers with an exported namesake, the exported bytes from
  Ubuntu `linux-libc-dev_6.8.0-155.155_amd64.deb` (hash-matched to the image) and the
  primary stable fix from the gregkh/linux GitHub mirror of the
  git.kernel.org/stable commit named in the record. The reviewer-pinned symbols must
  be in the fix's header hunk and absent from the exported bytes. The legacy
  `kernel-headers` origin without per-record evidence is no longer accepted.
- `masked-ffmpeg-v0.35.0-review.json`: 113 findings (59 CVEs in two FFmpeg copies),
  bound to the exact runtime checks and native inventory of upstream-vllm run
  51623596328 (artifact 17783218967); since 2026-12-30 the runtime checks come from run 52672355078 (artifact 18208813416).

Local replay of that run with ten freshly rendered profiles: 772 assessed,
6 risk-accepted (orjson, #2230, unchanged expiry), 0 unassessed; audio overlay
10 assessed, 0 unassessed. GPU execution is **not** verified by CI.

## 2026-12-24 year-end findings (On-prem Release run 51601153991)

The run stopped on 15 unassessed upstream vLLM findings in the unchanged
image (artifact 17775635430, same runtime `61ad5170…` and native `3b57e025…`
evidence as the existing reviews). Policy-wide `reviewedAt`/`expiresAt` are
unchanged; nothing is waived by extending a date.

| Finding | Result |
|---|---|
| linux-libc-dev CVE-2026-146231, 146232, 146233, 146234, 146236, 146237 | `kernel-20261224-review.json`: exact CVEProject `a0af2170` records name only KVM implementation files (`arch/*/kvm`, `virt/kvm`), absent from the header-only package |
| FFmpeg 8.1.1 CVE-2026-154752, 154754, 154760 | `masked-ffmpeg-20261224-review.json`: same 26 physically masked PyNvVideoCodec/OpenCV paths and runtime proof as the November reviews |
| vllm CVE-2026-151508 | New `disabled-engine-feature` origin: requires speculative decoding; the evaluator rejects any reviewed command containing `--speculative-config` |
| transformers GHSA-p9cj-vqc4-6qf6 | `unused-tools`: only the `transformers serve` CLI handlers are affected; workloads are pinned to `vllm serve` |
| orjson GHSA-x24x-6cph-g679, GHSA-8w9h-qcf8-jg86, GHSA-gxwc-9pfr-x84p | The scanner now reports the GHSA identifiers of the already risk-accepted CVE-2026-120506, 111182 and 111186. Exact GHSA entries repeat the 2026-12-21 owner decision with the same expiry (#2230) |
| **vllm CVE-2026-145037** | **Not assessed; still blocking.** `/v1/systemone` is registered unconditionally and affects Qwen3-family models, which the hermes profiles serve. It is reachable by the VideoQ API/worker pods allowed by the NetworkPolicy. Only the vLLM 0.34.0+ image update (#1806) or an explicit owner decision removes it |

Upgrading is not done here: vLLM v0.35.0 (`sha256:2bc6605f…` amd64, released
2026-12-08) and v0.34.0 exist, but the image change needs the GPU
qualification tracked in #1806. Local replay of the run's raw scan with ten
freshly rendered profiles: 1,493 assessed, 6 risk-accepted, 1 unassessed
(CVE-2026-145037).

## 2026-12-09 renewal

The applicability window was renewed to `2026-12-30T04:54:46Z` after re-checking a
fresh scan of the unchanged image (0 unassessed findings), all 725 kernel primary
records and all 49 FFmpeg/codec/audio records against current CVEProject data.
No finding, group, probe or mask changed. vLLM 0.35.0 is available; upgrading
needs GPU qualification (#1806). Details:
`docs/design/vllm-assessment-renewal-20261209.md`.

## 2026-11-20 extension and enforced codec contract

The new raw scan adds 173 Linux implementation findings and 33 FFmpeg findings
in already-masked native directories. Each Linux CNA record was fetched from
pinned CVEProject commit metadata, hashed and checked for affected program files:
all 173 list kernel implementation/internal-header paths, none exported UAPI.
The exact image/header inventory and absence of kernel modules remain required;
this does not assess the host kernel. Records are in `kernel-cve-review.json`.

The read-only audio overlay also contains FFmpeg 9.0.2 findings in encoders,
video paths and unsupported decoders. PyAV 19.0.2 is still the latest upstream
wheel at this review; these packages are not claimed patched. The v2 hash-locked
guard now forces both demuxer **and decoder** whitelists, permits read mode only,
and rejects unsupported stream codecs before caller decoding. Allowed codecs
are only `mp3`, `mp3float`, `pcm_s16le` and `flac`. This closes the ambiguity that
WAV can carry codecs other than PCM. The private gateway sends PCM16 WAV to
Whisper. Other WAV subtypes must be normalized by the gateway, not passed directly.

The 29 additional overlay assessments require fresh actual-image proof of guard
identity, successful supported decoding, RTSP rejection and rejection of a real
A-law WAV input, plus the exact allowed-codec list. The scanner, raw findings,
package identities, locations, mandatory mounts and existing expiry are retained.
`native-codec-cve-review.json` records the pinned primary CNA sources/hashes and
FFmpeg references. A missing/changed proof is blocking. This is configuration
mitigation for fixed VideoQ services, not a blanket FFmpeg or vLLM approval.

# Upstream vLLM applicability review

## Enforced native-library isolation and local audio

Grype catalogs native FFmpeg libraries and Go components embedded in Mooncake
that were not represented by the earlier scan. The chart now mounts empty,
read-only directories over PyNvVideoCodec, OpenCV's bundled native libraries and
Mooncake. Their code is absent from the serving filesystem namespace. These
profiles do not support video inputs or Mooncake KV transfer. The assessment
requires exact package/CVE/PURL/file locations, every mandatory mount, no other
container that can write the mask volume, and an actual-image probe proving the
directories are empty and read-only. Findings remain visible in the raw scan.

The audio volume also contains a trusted `sitecustomize.py`, copied only from
`audio_guard.py` after its hash is checked against the wheel manifest. It rejects
network URLs and custom I/O callbacks and forces PyAV protocols/formats to local
MP3/WAV/FLAC, covering the RTSP redirect path in CVE-2026-107696. A runtime proof
must verify the loaded guard hash, rejection before network I/O and successful
WAV decoding. A changed guard, writable/missing mount, library location, CVE or
package version prevents the corresponding assessment. No upstream patch or
zero-raw-findings claim is made. The existing short expiry still applies.

Historical counts and verification records below describe their original scans.

VideoQ uses the unmodified `vllm/vllm-openai` v0.33.0 Linux amd64 image, pinned
by its platform digest in the inference chart. No VideoQ vLLM image is built or
published. Four upstream audio wheels and patched dnspython 2.9.2 are locked by URL, version, size and SHA-256
in the chart's `files/vllm-audio-wheels.json`; setup verifies and extracts them on
a separate volume. No installer, dependency resolver or source build runs in the
serving image. Runtime mounts the audio volume and model weights read-only.

## Findings remain visible

The 2026-11-15 raw scan contains 640 HIGH/CRITICAL findings, including 179 newly
reviewed kernel findings and CVE-2026-128089 in the base dnspython 2.9.1. The 179
Linux CNA records and their source hashes are retained in `kernel-cve-review.json`.
The base DNS finding remains visible: acceptance requires a fresh actual-image
probe proving that the locked 2.9.2 wheel resolves from `/opt/videoq-audio` and
rejects the upstream bounded WKS reproducer. Missing, stale or failed runtime
evidence does not pass. The previous four-wheel runtime proof is historical and
does not prove the new five-wheel configuration.

The current five-wheel image probe passed in
[CI run 43615358433](https://github.com/videoq-jp/videoq/actions/runs/43615358433),
artifact 14121732864, source commit `8f16b6664a5e6118b733782a98aa4800385df375`.
Its JSON confirms dnspython 2.9.2 at `/opt/videoq-audio/dns/__init__.py`, rejection
of the bounded out-of-range WKS input, all five locked distributions, and no
unassessed image or blocking overlay findings. This is actual-image CPU/import
verification; the earlier GPU inference evidence remains historical.

A passing applicability
check is not a claim that the upstream packages are patched or that the raw scan
is empty. `runtime-assessment.json` permits only the exact listed CVE/package/PURL
combinations, after verifying actual image files and all ten rendered deployment
variants (five NVIDIA profiles, including the shared RTX 4090 profiles,
with downloads enabled and disabled).

| Finding scope | Raw count | Evidence and applicability |
|---|---:|---|
| Linux implementation CVEs attributed to `linux-libc-dev` | 618 | The image contains 990 verified non-executable UAPI header/documentation files, and no kernel binaries/modules. Their sorted paths, modes and SHA-256 values must match the reviewed aggregate. The 233 additions after the original assessment were checked against Linux CNA affected program files; the records are in `kernel-cve-review.json`. This does not assess the host kernel. |
| APT acquisition | 2 | Serving does not perform package acquisition. Setup runs in the separate gateway image, and the serving filesystem is read-only under UID 10001. |
| GnuPG ASCII-armor parser | 10 | The fixed model-serving commands do not invoke GnuPG or process OpenPGP messages. |
| OpenSSL PKCS#7 verification / DTLS retransmission | 4 | These operations are not provided by the reviewed HTTP model endpoints or uploaded-audio decoder. Ordinary HTTPS TLS is not DTLS or PKCS#7 verification. |
| pip's vendored installer dependencies | 5 | Image-layer inspection identifies `pip/_vendor/bom.cdx.json`. Native package resolution outside that directory selects msgpack 1.2.4, setuptools 80.10.2 and urllib3 2.8.0 for serving. Audio setup extracts locked wheels without invoking pip, downloading installer caches or executing setup.py. Interactive/build uses are excluded. |
| dnspython WKS zone-text parser | 1 | Vulnerable 2.9.1 remains in the immutable image. The serving runtime must instead import fixed 2.9.2 from the hash-locked read-only overlay; the actual-image parser probe and its matching lock are mandatory. |

Primary references:

- [Ubuntu UAPI header package](https://packages.ubuntu.com/noble/linux-libc-dev)
- [APT advisory](https://ubuntu.com/security/CVE-2026-109518)
- [GnuPG armor parser advisory](https://dev.gnupg.org/T7906.html)
- [OpenSSL PKCS#7 advisory](https://openssl-library.org/news/secadv/20260609.txt)
- [OpenSSL DTLS advisory](https://openssl-library.org/news/secadv/20260929.txt)
- [pip's vendored libraries](https://github.com/pypa/pip/tree/main/src/pip/_vendor)

## Enforcement

`.github/workflows/upstream-vllm.yml` retains the unsuppressed image scan, installed
audio-volume scan, exact-image inventory, runtime import/codec checks and evaluated
findings. Grype collects the report first; the following evaluator fails on any
unreviewed HIGH/CRITICAL/UNKNOWN finding. Raw findings are never removed by VEX or
an ignore file. Missing inventories, changed file hashes, changed runtime package
versions, writable roots, altered commands/hooks, writable model/audio mounts and
expired assessments all fail closed. The EmbeddingGemma 2 runtime also requires
the reviewed `TORCHDYNAMO_DISABLE=1` setting alongside eager mode. This is
[PyTorch's upstream runtime switch](https://github.com/pytorch/pytorch/blob/v2.14.0/torch/_dynamo/eval_frame.py),
not an engine source change. Each audio scan must contain exactly the
five locked installed distributions and match the provisioning receipt. The
applicability evaluator additionally binds the runtime probe source hash and
rejects fallback to the old base DNS module, wrong versions, failed range checks,
and evidence from an earlier overlay lock. No arbitrary CVEs in dnspython are
covered by this exact finding review.

This evaluation covers only the reviewed chart workloads: numeric UID 10001,
no privilege escalation, dropped capabilities, no service-account token, fixed
local model paths and no arbitrary startup/model Python code. It does not cover
interactive package operations, other images, site overrides or the host kernel.
Reviews expire in at most 30 days. Image/model/argument/dependency changes require
fresh file and runtime verification before updating the assessment.

The inspection results and actual GPU checks are tracked in
[the verification record](../../../../docs/verification/upstream-vllm-inspection.json).

## 2026-11-26 exact kernel implementation review

`kernel-20261126-review.json` retains 75 complete primary Linux CNA records at
CVEProject commit `7e4de3c1bcb5d5a1818ac5b96c2cf5370cad98b8`, their individual
SHA-256 hashes, affected source paths and the exact 990-file native inventory.
The new group requires the exact CVE, image, package version, normalized PURL
and scanner locations. Original Grype PURLs including `upstream=linux` are
retained separately from the normalized compatibility representation.
Every listed affected path is kernel implementation or an internal header,
absent from this user-space package; internal `include/net/mptcp.h` is distinct
from exported `/usr/include/linux/mptcp.h`. There is no wildcard kernel-CVE rule.
Changes to the evidence, contents, paths, modes, commands or security contexts
invalidate acceptance. The native collector rejects symlinks, executable files,
ELF and modules; the evaluator verifies the complete hashed inventory.

The review retains the existing owner, expiry and serving restrictions. It is
neither a patched-image claim nor a host-kernel assessment. At that initial
header review, 22 new FFmpeg image/overlay findings remained blocking and
required separate review. A retained
same-image artifact can test this evaluator; final acceptance still requires a
fresh native probe and full unsuppressed scan of the immutable serving image
and audio overlay with all ten rendered workload configurations checked.

## 2026-11-26 exact masked image-library findings

`masked-ffmpeg-20261126-review.json` retains the 11 pinned primary CNA records
and their hashes, exact FFmpeg 8.1.1 image tuples and 26 locations, plus the
reviewed native inventory and complete check set from artifact `15080457487`
(run `45738439321`, source `1fbedd44`, merge `1d3a54b3`, immutable amd64 image
unchanged). This explicitly replaces the old 9.0.2 overlay proof; that complete
old proof is retained as a non-executable historical test fixture. The evaluator requires
this evidence for these exact CVEs; aliases, other versions, locations and
platforms cannot extend it. All raw HIGH/CRITICAL findings remain visible.

The observed four empty read-only masks, absent executable module imports,
26 denied absolute native loads, blocked TorchCodec decoder/core imports and
seven exact hash-verified overlay ELF mappings establish physical exclusion
of these image copies in the reviewed workloads. Every staged import/serving
mapping and normalized automatic waveform/reference check is bound to the
reviewed receipt. The existing owner, expiry, ten rendered profile gates and
kernel inventory checks remain unchanged. An incomplete or changed proof,
probe source, model command, mount or dependency requires fresh review.

The check-set comparison now pins published PyAV 19.0.2 / FFmpeg 9.1 wheel
`75fd08d2`, all 227 members, probe `ac0c165d`, lock `d3cac735` and guard
`bb523747`. All 14 native checks passed; the observed whole job still failed
at assessment because it used the previous proof. With this proposed proof,
local evaluation of that retained artifact and all ten rendered profiles accepts
979 reviewed image findings with no unassessed image finding. The audio scan
contains zero raw matches and zero ignored findings: no new audio waiver is
introduced. Historical positive/hostile tests stay isolated; the real active
evaluator rejects the old receipt and mutated current evidence. Another wheel,
probe, adapter or dependency change still requires a fresh native receipt and
explicit review. These 11 image assessments never approve overlay findings.
`nativeFilterTraceComplete=false` remains explicit: this is physical code
exclusion, not complete native filter tracing or an upstream patch claim.
The proof covers CPU imports/preprocessing, not GPU/full-model execution or the
host kernel. JSON equality is not artifact authentication: the caller must use
the protected trusted native workflow and verify its source/run provenance.

## 2026-11-27 additional findings and release recovery

Issue #1754 tracks the separate release failure at main `6ea74c9b`, run
`45966108942`, job `140395168535`, attempt 1. The unsuppressed scan added 34
`linux-libc-dev 6.8.0-147.147` CVEs and two FFmpeg 8.1.1 CVEs
(`CVE-2026-135706`, `CVE-2026-135709`). The actual audio overlay scan had zero
matches and zero ignored matches. The inventory and complete native runtime
checks passed; the job failed only at the unassessed-finding gate.

The two additional review files preserve the original 75 kernel and 11 masked
FFmpeg reviews unchanged. They retain all 36 new primary CVE JSON records and
hashes from CVEProject commit `b0cd7b5412b9aa02e40e3ab97d536b87dc57f8bc`.
The 34 kernel implementation/internal-header paths are absent from the exact
990-file user-space header inventory, including `io_uring/io-wq.c` and internal
`include/asm-generic/tlb.h`. Host-kernel applicability remains outside this
package-content review. The two FFmpeg findings have exactly the same 26 masked
locations; they require the complete current denial/mapping proof and never
approve findings in the separately scanned loaded FFmpeg 9.1 audio overlay.

Artifact `15183042431` has GitHub digest
`sha256:23d2e89ed0c1e3067562b17ee49b98560a14aaea391175ce50f6c29ea272e112`.
The downloaded ZIP matches that digest and all 19 downloaded files. Its actual
native inventory and runtime check set exactly match the existing current
proof. Replaying the retained raw scan with all ten actual Helm renders accepts
1,015 priority findings for this exact workload, with zero unassessed image or
audio findings. All 7,597 raw image matches are retained without suppression.
This replay is recorded under `additionalFindingReview20261127` in the
verification record; it is not a successful new signed release.

Changed CVEs, aliases, versions, PURLs, scanner locations, native files, mounts,
commands or proof fail closed. The additional reviews retain the existing
expiry of `2026-12-10T21:05:42.246607+00:00`; extending the global policy alone
cannot renew them. Fresh normal On-prem Release, signature/publication, staging
and CPU acceptance are tracked in #1754. Customer production promotion and
upgrades still require their operator's action.

The 2026-11-28 review adds only CVE-2026-137907 (FFmpeg boxblur) for the exact
FFmpeg 8.1.1 tuple at the 26 physically masked native locations. The review pins
Operations run46123718202, artifact15254468052 and its archive digest, the complete
runtime/native checks and an immutable primary CVE record. The separately loaded
FFmpeg9.1 audio wheel remains subject to its own scan and guard proof. Missing
proof, different paths/version/PURL, another CVE or the 2026-12-10 expiry blocks
acceptance. This is physical exclusion in the reviewed serving namespace, not a
claim that the upstream image is patched or that all filters are unused.

## 2026-12-21 review and orjson risk acceptance

Run 50743866707 (main `e95e2a37d`) failed with 273 unassessed findings for the
unchanged image (263 image, 10 audio). They are handled as follows; every
addition lapses with this policy at `2026-12-30T04:54:46Z`, and the image
update remains tracked in #1806.

| Findings | Count | Handling |
|---|---|---|
| `linux-libc-dev` Linux CNA records | 233 | Added to the `kernel-headers` group. All are PUBLISHED Linux CNA records pinned at CVEProject `43c0f5c1` (`kernel-cve-review.json`, `additionalReview20261221`); no affected file is an exported UAPI header in the exact inventory. The four `include/linux/{tcp,net,bpf,btf}.h` name collisions change kernel-internal structures absent from the v6.8 UAPI headers. |
| FFmpeg 8.1.1 / Go modules in masked native directories | 10 / 5 | Added to the existing `masked-native` groups; locations are unchanged and remain masked. |
| FFmpeg 9.1 in the audio overlay | 10 | `audioAssessments`: all are libavfilter video or visualization filters; the audio path never builds a filter graph from request data. |
| dbus, shadow (`login`/`passwd`), glibc | 6 / 2 / 4 | `unused-tools`: no D-Bus bus, no account management tools, no setuid execution under `no_new_privs`. |
| orjson 3.13.0 | 3 | `riskAccepted`, not `not_affected` (see below). |

`riskAcceptances` records an explicit owner decision to accept a reachable
finding for a short period. Embedding responses are serialized with
`orjson.dumps` (`vllm/entrypoints/serve/utils/api_utils.py`), so
request-derived data can reach CVE-2026-120506 and CVE-2026-111186, and no
fixed orjson release exists. The evaluator accepts an entry only for an exact
CVE/package/version/PURL tuple, only for `orjson`, only with an owner decision
and a tracking issue, and only while it is valid: at most 14 days and never
past the policy expiry. Accepted findings are reported separately as
`riskAccepted`, never as `accepted`. Replace it with a hash-locked
`runtime-overlay` of a fixed orjson or an image update; see #2230.

## 2026-12-21 renewal

The policy window was renewed to `2026-12-21T14:51:27Z`–`2027-01-19T14:50:27Z`
for the unchanged image, after a fresh scan (run 50818176861 on `c798e5387`:
1,482 assessed, 3 risk-accepted, 0 unassessed). All 958 kernel primary records
and 59 FFmpeg/codec/audio records were re-checked against CVEProject
`b605c111`; only three kernel records changed (CVE-2026-97951, CVE-2026-98231
and CVE-2026-98890), and all three are now REJECTED, so no affected file moved
into the installed UAPI headers. The seven dependent reviews were renewed with
the policy; their rows and evidence are unchanged. orjson 3.13.0 still has no
fixed release, so its risk acceptance was renewed for 14 days, to
`2027-01-05T14:30:00Z` (#2230; renewed on 2026-12-22 because no fixed orjson release exists).

## 2026-12-23 additions

A grype DB update added seven High findings on the unchanged image:

- `linux-libc-dev 6.8.0-147.147`: CVE-2026-146231, 146232, 146233, 146234, 146236 and 146237. Their
  CVEProject primary records (`310ffe89`) affect only KVM implementation files and the internal
  `virt/kvm/kvm_mm.h`. Nothing is under `include/` or UAPI. They are added to the generic
  `kernel-headers` group, and `kernel-cve-review.json` (`additionalReview20261223`) records them.
- `vllm 0.33.0`: CVE-2026-151508 (MRV1 speculative-decoding DoS, fixed in 0.34.0). In v0.33.0,
  speculative decoding is enabled only by `--speculative-config` or the `--spec-*` engine arguments,
  and no request can enable it. None of the 13 `allowedArgs` contains them, and `verifyWorkload`
  pins every rendered vLLM container to an exact `allowedArgs` entry. Assessed as `unused-tools`
  (`vulnerable_code_not_in_execute_path`) until the policy expiry. The upgrade is tracked in #1806.

## 2026-12-24 additions

The scanner database now also reports four High/Critical findings by their GitHub advisory IDs:

- `orjson 3.13.0`: GHSA-x24x-6cph-g679, GHSA-8w9h-qcf8-jg86 and GHSA-gxwc-9pfr-x84p. These are the
  advisory IDs of CVE-2026-120506, CVE-2026-111182 and CVE-2026-111186. Each finding's `Aliases`
  lists both IDs, and the scanner now reports both. Risk acceptances match the exact ID, so each
  GHSA ID gets its own entry. Each entry repeats the owner decision, review time and expiry
  (`2027-01-05T14:30:00Z`) of its CVE entry. This is not a new acceptance (#2230).
- `transformers 5.20.2`: GHSA-p9cj-vqc4-6qf6 (CVE-2026-145808, fixed in 5.25.0). The missing
  `force_model` check is in the `transformers serve` HTTP handlers. `verifyWorkload` pins every
  assessed-image container to `['vllm', 'serve']` with a reviewed `allowedArgs` entry. vLLM v0.33.0
  never imports `transformers.cli`. Assessed as `unused-tools` (`vulnerable_code_not_in_execute_path`)
  until the policy expiry. The upgrade is tracked in #1806.
- `ffmpeg 8.1.1` (PyNvVideoCodec and opencv_python_headless.libs): CVE-2026-154752, CVE-2026-154754 and
  CVE-2026-154760. The findings have the same 26 locations as the existing `masked-native` ffmpeg group,
  so they join that group. The mandatory empty, read-only masks and the actual-image runtime probe
  (`security.maskedNative`) apply unchanged. This does not claim an upstream patch.
- `vllm 0.33.0`: CVE-2026-145037 (GHSA-ghj5-7hx8-v4wp, fixed in 0.34.0). `POST /v1/systemone` accepts
  `chat_template_kwargs` that skip `validate_chat_template()`, and v0.33.0 always registers the route, so the
  vulnerable code is reachable. The chart NetworkPolicy (enabled by default, no public ingress) admits only the
  VideoQ api/worker pods, and no VideoQ code calls that endpoint, but a compromised client pod, a disabled
  NetworkPolicy or an exposed Service could still exploit it. It is therefore a time-limited risk acceptance
  (`riskAcceptances`, owner decision 2026-12-25), not a `not_affected` claim, and expires on
  `2027-01-05T14:30:00Z`. The upgrade is tracked in #1806.

## 2026-12-27 additions

- The `orjson 3.13.0` risk acceptances (CVE-2026-120506, CVE-2026-111182, CVE-2026-111186 and their
  GHSA IDs GHSA-x24x-6cph-g679, GHSA-8w9h-qcf8-jg86, GHSA-gxwc-9pfr-x84p) were re-reviewed and renewed by
  owner decision (#2230): `reviewedAt` `2026-12-26T19:10:00Z`, `expiresAt` `2027-01-09T19:10:00Z` (the
  14-day maximum `findRiskAcceptance` allows; within the policy expiry). No fixed release exists (PyPI
  3.13.0, no patched version in any advisory), and the assessed v0.35.0 image still ships orjson 3.13.0.
  CVE-2026-120506 is reachable (and CVE-2026-111186 cannot be shown unreachable) in the embedding serving:
  `create_json_response()` (unchanged from 0.33.0 to 0.35.0) writes `/v1/embeddings` responses (nested
  arrays) with `orjson.dumps()`, so this stays a risk acceptance rather than `not_affected`. CVE-2026-111182:
  vLLM calls `orjson.loads` only in the unconfigured hf3fs KV-transfer metadata server. Accepted because an
  attacker controls only the input text, not the numeric arrays the model emits, and the NetworkPolicy admits
  only the VideoQ api/worker pods. Next review before `2027-01-09T19:10:00Z`.

## 2026-12-30: orjson replaced by a locked pure-Python overlay

- No fixed orjson exists (PyPI latest 3.13.0, released 2026-10-07; GHSA-x24x-6cph-g679,
  GHSA-8w9h-qcf8-jg86 and GHSA-gxwc-9pfr-x84p list no patched version on 2026-12-30). No unaffected
  cp314 wheel exists either: CVE-2026-120506 affects 3.10.6 through 3.13.0, and cp314 wheels start at 3.11.1.
- The six orjson risk acceptances are removed. Instead, `provision_audio.py` installs
  `apps/inference/whisper/orjson_overlay.py` as `/opt/videoq-audio/orjson/__init__.py`, verified against
  `orjsonOverlaySha256` in `files/vllm-audio-wheels.json`. It is a stand-in built on the standard `json`
  module, **not a fixed orjson**: vLLM no longer imports the native Rust serializer and parser where all three
  flaws live. The native orjson 3.13.0 stays in the image and in the raw scan, and is assessed as
  `runtime-overlay` (`not_affected`) only while the actual-image probe `security.orjson` proves the following:
  `import orjson` and vLLM `create_json_response()` resolve the overlay by path, version (`videoq-overlay-1`)
  and SHA-256; its output for embedding responses, NumPy arrays (float16/32/64, integers, booleans),
  non-string keys and `loads` is byte-identical to the image's native module; and out-of-range integers
  still take vLLM's `JSONResponse` fallback.
- The probe change and the new lock hash refresh `masked-ffmpeg-v0.35.0-review.json`. Its
  `requiredRuntimeChecks` and `probeSourceSha256` now come from the inspection run of this change, and its
  113 rows are unchanged. Policy-wide `reviewedAt`/`expiresAt` and every other group are unchanged.
- Not verified: GPU serving and throughput with the overlay. See section 4b of
  `docs/verification/vllm-0.35-gpu-acceptance-procedure.md`.

## 2026-12-30: 33 new linux-libc-dev findings

The inspection of #2299 (run 52672355078, artifact 18208813416) stopped on 33 new findings in the unchanged
`linux-libc-dev 6.8.0-155.155`: CVE-2026-157508, CVE-2026-157513, CVE-2026-157517, CVE-2026-157527, CVE-2026-157529, CVE-2026-157530, CVE-2026-157541, CVE-2026-157545, CVE-2026-157551, CVE-2026-157561, CVE-2026-157562, CVE-2026-157566, CVE-2026-157574, CVE-2026-157576, CVE-2026-157585, CVE-2026-157594, CVE-2026-157596, CVE-2026-157597, CVE-2026-157598, CVE-2026-157599, CVE-2026-157600, CVE-2026-157603, CVE-2026-157606, CVE-2026-157638, CVE-2026-157639, CVE-2026-157643, CVE-2026-157651, CVE-2026-157659, CVE-2026-157664, CVE-2026-157671, CVE-2026-157678, CVE-2026-157680, CVE-2026-157694. They appeared after the last successful main
inspection (2026-12-28).

- All 715 rows (the 682 existing and the 33 new) are re-pinned to CVEProject cvelistV5 commit
  `a9ef33099a63847a08cec159098860778d4a3136`. The existing rows' affected program files are unchanged.
- Every new record is `PUBLISHED` and lists only kernel implementation or internal paths, under
  Documentation/networking, drivers/infiniband, drivers/net, drivers/usb, fs/ext4, include/net, kernel/events, lib/xarray.c, mm/mremap.c, net/bluetooth, net/core, net/ipv4, net/ipv6, net/mac80211, net/netfilter, net/sctp. None is installed under `/usr/include`, none is UAPI, and none collides with an
  exported header, so no new internal-header proof is needed. The 14 existing proofs are unchanged.
- The 33 IDs join the `kernel-headers-exact-files` group. The review's `reviewedAt` is 2026-12-30T04:10Z,
  and its `expiresAt` stays at the policy expiry. No evaluator change, no host-kernel claim.
- Local replay of that run's raw scan with this policy: 849 assessed, 6 risk-accepted (orjson), 0 unassessed.
