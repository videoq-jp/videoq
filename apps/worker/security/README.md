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

FFmpeg 9.1 is built from checksum-pinned official source, whose release signature
was verified against the FFmpeg signing key
`FCF986EA15E6E293A5644F10B4322F04D67658D8`. It retains file/pipe and HTTP(S)/TCP/TLS
for object-storage range reads, and LAME for MP3 output. RTSP/SDP/RTP demuxers and
RTSP/RTP muxers remain disabled; the build requires `libavformat/rtsp.o` to be
absent. The final-image check verifies the actual version, source digest,
configuration and protocol inventory, and exercises WAV, MP3 encode/decode, PNG, MP4 audio/frame extraction and a real
loopback HTTP byte-range probe/seek/clip with exact sample comparison.

Both native executables carry standard ELF `.note.package` metadata. The default
Syft ELF cataloger must identify `pkg:generic/ffmpeg@9.1` at both
`/usr/local/bin/ffmpeg` and `/usr/local/bin/ffprobe`; the scan fails if either
location or the reviewed package identity is missing, even in assess mode.
Previously the custom binaries were absent from the inventory. Raw scanner
reports remain unfiltered. A real binary with its package note removed was
rejected by this required-inventory check. The old 9.0.2 RTSP applicability VEX
and its expiry are retired; new HIGH/CRITICAL findings block distribution.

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
The old generic Python FIPS applicability VEX is removed. The on-prem FFmpeg
inventory requirement is separate from the Lambda hashlib backport proof.

## Lambda native media

The Lambda image retains the supplier's glibc-2.28-compatible LGPL codec set,
including AV1 software decoding, at FFmpeg 9.1 plus exact source commit
`b2efecda3dee39d2c66c6600ee2852961a103761`. See
[ffmpeg-lambda](ffmpeg-lambda/README.md) for the checksum-pinned retained archives,
unchanged-code packaging checks, license receipt and native regression probes.
Its production and candidate scan policies require the same two-executable
standard ELF package identity as the on-prem worker. A successful hashlib proof
does not waive the required FFmpeg inventory.

## Lambda SQLite duplicate

The pinned AWS image also bundles SQLite under `/var/lang/lib`, outside DNF's
ownership. Updating the OS RPM alone leaves its older ELF package identity in
the production filesystem. CI47532683772 found `3.40.0-1.amzn2023.0.8` there
after DNF had installed `sqlite-libs-3.40.0-1.amzn2023.0.10` in `/usr/lib64`.

`verify_lambda_sqlite.py --install` requires the fixed Amazon Linux release
line (revision 10 or newer), verifies the installed RPM's files and ownership,
and changes only the three expected bundled SONAME paths into links to that
verified payload. It rejects missing/extra files and escaping symlinks. A fresh
Python process checks the actual `/proc/self/maps` path and exercises Unicode
parameter binding, transaction rollback, integrity checking and backup. The
receipt records the exact RPM version, native payload hash and architecture.
CI repeats the verification in native AMD64/ARM64 production images with a
read-only root filesystem, UID10001 and no network, and retains the results.

No scanner exception or severity change is added. The underlying advisory is a
SQLite CLI `.recover` issue; a scanner match on shared-library package identity
is not proof that VideoQ exposes that CLI behavior. We nevertheless replace the
stale duplicate with the official package instead of waiving the finding.
The strict raw image scan must succeed before publication. This does not claim
to update a host kernel or qualify NVIDIA models.

References: [Amazon Linux ALAS2023-2026-3573](https://alas.aws.amazon.com/AL2023/ALAS2023-2026-3573.html),
[SQLite CVE scope](https://www.sqlite.org/cves.html).
