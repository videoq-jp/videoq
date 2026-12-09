# Audio gateway runtime security

The CPU gateway uses a digest-pinned Wolfi runtime with maintained Python 3.12,
SQLite (>= 3.54.1, from Wolfi `sqlite-libs`), zlib 1.4, glibc and C++ runtime packages. Build tools and pip are
absent from the serving image; its shell and package-manager executables are
removed. It runs as numeric UID 10001 with a read-only root in the chart.

`verify_sqlite.py` checks the actual loaded version, package record, absence of
the SQLite CLI, FTS5 negative-rowid prefix queries and the upstream secure-delete
corruption regression. `verify_zlib.py` checks both Python and ctypes library
versions plus zlib/gzip/ZIP round trips.

FFmpeg 9.1 is built from the SHA256-pinned official source after verifying its
release signature against key `FCF986EA15E6E293A5644F10B4322F04D67658D8`.
Networking and RTSP remain disabled, with only file/pipe protocols and no
`libavformat/rtsp.o`. The final-image verifier checks actual versions, source,
configuration and protocol/demuxer inventories, plus WAV, MP3 encode/decode,
PNG and MP4 audio/frame extraction. These checks remain active with Python
optimization enabled.

Both executables carry standard ELF package metadata with the actual
LGPL-2.1-or-later build license. `cpu-grype.json` requires the default Syft ELF
cataloger to identify `pkg:generic/ffmpeg@9.1` at both native binary paths.
An empty scan cannot pass when a binary is missing from the inventory. Raw
findings remain unfiltered; the old FFmpeg VEX and its deadline are retired.
New HIGH/CRITICAL findings block distribution. The real-container regression
checks public Japanese speech and silence through MP3/AAC media processing,
with a read-only root and an isolated serving network.

The earlier Debian source-build helpers and SQLite/zlib VEX records in this
folder are retained for reproducing historical releases. They are no longer
used by the current Dockerfile or Grype policy.

- [SQLite releases](https://sqlite.org/changes.html)
- [zlib releases](https://zlib.net/)
- [FFmpeg releases](https://ffmpeg.org/download.html)
- [CVE-2026-107696](https://security-tracker.debian.org/tracker/CVE-2026-107696)

# Upstream NVIDIA inference inspection

The upstream vLLM image remains digest-pinned and unmodified. Its complete raw
scan is assessed separately against the exact serving configuration, runtime
imports, read-only native-library masks and the hash-locked local-audio guard.
See [the vLLM runtime assessment](../../vllm/security/README.md).
