# Lambda FFmpeg packaging

`pins.json` records the exact BtbN LGPL 9.1 snapshot, source commit, architecture,
archive and original executable hashes. `package.py` takes a local verified
archive and creates a fresh output directory. It executes neither the archive
nor an extracted binary, and only extracts the two named regular executables
and LGPL notice. The original archives and their notices remain unchanged.

The helper adds a standard FDO `.note.package` section using GNU objcopy, so the
default Syft ELF cataloger can inventory both native executables. It verifies
all original sections unchanged except the precisely appended section-name
string, and compares the addresses, sizes, alignment and bytes of every
allocated section. The receipt contains the actual upstream build suffix,
source commit, original and packaged executable hashes. Release version 9.1
is not a replacement for the complete upstream source identity.

The Lambda Dockerfile uses this helper in a disposable compiler stage. The
unchanged archives are retained in the public
[dependency snapshot](https://github.com/videoq-jp/videoq/releases/tag/dependency-ffmpeg-9.1-btbn-20261128),
so builds do not depend on the supplier's 14-day daily retention. `download.py`
retrieves an architecture-specific archive without authentication, bounds its
size and verifies its pinned SHA256 before moving it into place. Packaging
checks that hash again and verifies the exact extracted executable hashes.

The final image includes the supplier's LGPL notice, source receipt and
`verify_lambda_ffmpeg.py`. Build-time and isolated native CI probes check the
receipt, actual executable hashes/version, AV1 CPU encode/decode, H264/AAC MP4
audio/frame extraction, MP3 encode/decode and real HTTP range/probe/seek/clip.
The native AMD64 job is a required worker check; the production ARM64 candidate
scan also records a networkless, read-only, non-root native media result.

Both Lambda production and candidate scan policies require the FFmpeg package
identity at both executable paths. The standard package note does not inventory
all separately maintained libraries statically linked by the supplier; do not
interpret it as a separate SBOM for every embedded dependency.
