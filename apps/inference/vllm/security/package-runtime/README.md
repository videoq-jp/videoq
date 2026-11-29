# vLLM package runtime candidate inputs

These inputs prepare issue #1806. They are **not adopted** by any chart, runtime
policy or publisher. They do not establish a passing final-image scan or GPU
execution. The current production profile remains on its existing image and
assessment until a replacement is qualified and delivered.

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
changed header files and no additions/removals. The old comparison uses the
original authenticated dpkg MD5 inventory, not a new native SHA256 measurement.
DMA, IOMMU and RDMA headers are among the changes. Do not classify the update
as GPU-unaffected from this inventory alone or claim that it patches the host
kernel. Compare Linux paths inside a case-sensitive filesystem or archive;
extracting them through a case-insensitive host filesystem loses distinct names.

Before adoption, implement the offline, hash-checked package installation and
controlled native-file removal, fingerprint actual base/candidate file contents,
verify dependencies and ABI, and run native AMD64 import/CLI/audio/guard/negative
and recovery/cryptographic checks with an unsuppressed final-image scan. Review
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
