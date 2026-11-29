# CPython hashlib upstream backport

CVE-2026-119170 affects the `usedforsecurity` / OpenSSL FIPS property selection
in CPython 3.14.10. Until an official fixed AWS base is available, the Lambda
image builds only `_hashlib` from the exact upstream fix at
[7d9da9208fc3dc126bebca6844dfe312afc43c34](https://github.com/python/cpython/commit/7d9da9208fc3dc126bebca6844dfe312afc43c34).
`cpython-hashlib/manifest.json` pins the complete source and license bytes.
The build uses the exact image's Python headers and ABI. A separate compiler
stage leaves no compiler in the Lambda runtime. Installation checks the original
module, source and replacement hashes and atomically replaces its inode.
The development image uses the same backport against its own headers.

The reported Python release remains 3.14.10, so the raw binary-version finding
remains visible. `production-grype.json` permits a `fixed` evaluation only after
`verify-worker-runtime.py` proves the loaded module path/hash, exact upstream
source receipt and native startup FIPS behavior. The scanner binds this proof
to the registry manifest, config digest, ARM64 platform and Syft inventory;
a local candidate proof cannot authorize the production assessment. Missing or
stale proof fails even in `assess` mode. There is no temporary applicability
exception for this patched binary.

CI scans the locally built production target with `candidate-grype.json` and a
fresh `workerCandidateProof`. This separate path requires the exact Docker tag,
Syft tag/name, config digest, ARM64 platform and the same source/native runtime
checks. It rejects registry scans and registry-style proofs. Operations continues
to use `production-grype.json`, which accepts only an immutable registry-image
proof and rejects a local-candidate marker. Either missing or ambiguous scope
fails; the local CI result cannot authorize the production assessment.

The worker's existing fail-closed FIPS guard remains at handler import and each
invocation. This does not enable or certify FIPS operation. The startup probe
activates FIPS properties with ordinary providers only, verifies that security
hash construction is refused and the explicit non-security use still works.
It starts a fresh isolated Python process: changing properties after digest
caching is not a valid startup test.

CI exercises the native ARM64 Lambda image, SHA256/HMAC/PBKDF2 compatibility,
native AMD64 development image, and actual image mutations: original binary,
forged checksum receipt, and missing receipt. Setup failures, unrelated errors,
escaped mutations and stale reports cannot count as successful detection.
A clean-image recovery run must match the baseline.

Retire this source backport, fixed VEX and their dedicated build stages when
upgrading to an official fixed Python image. The builder deliberately rejects a
new Python release rather than silently applying private-ABI source across it.

# On-premises native dependencies

The on-prem worker uses a digest-pinned Wolfi serving runtime and its maintained
Python 3.14, SQLite, zlib and C/C++ libraries. Locked wheels are prepared in a
separate canonical Python build stage. Pip, uv and compilers are not shipped.

FFmpeg 9.0.2 is built from checksum-pinned official source. It retains file/pipe
and HTTP(S)/TCP/TLS for the existing object-storage range reads, and LAME for MP3
output. RTSP/SDP/RTP demuxers and RTSP/RTP muxers are disabled. The build requires
`libavformat/rtsp.o` to be absent, so the vulnerable RTSP redirect implementation
is not linked. The final-image check exercises WAV, MP3 and PNG output and checks
the actual binary configuration and protocol/demuxer inventories. The exact
FFmpeg 9.0.2 / CVE-2026-107696 assessment retains the raw finding and expires with
the worker policy on 2026-12-05. Other CVEs or versions remain blocking.

## Periodic production inspection

Operations resolves the immutable image actually running in Lambda. Before
applying the backport-specific fixed evaluation it checks the ARM64 image,
reviewed guard/handler hashes, upstream source receipt, loaded extension hash,
startup semantics and the guard/import/invocation refusal. The probe is
networkless, read-only and non-root. Its manifest/config identity must match
the unsuppressed Syft/Grype scan; an older unpatched deployment fails.
Containerd image/index IDs are distinguished from the actual config digest.

The on-prem worker uses the distribution-maintained Wolfi Python, which already
has the corrected startup semantics. Its final image runs the same native
SHA256/HMAC/PBKDF2 and FIPS startup checks without replacing the distro extension.
The old generic Python FIPS applicability VEX is removed. The separate FFmpeg
code-removal assessment above remains time-limited and is not a Python fix.
The production Lambda policy never applies that on-prem-specific FFmpeg VEX.
