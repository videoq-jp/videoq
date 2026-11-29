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

This directory is preparation for the Lambda image update. It is not yet used
by the Dockerfile. The daily upstream asset must be retained at a permanent,
checksum-verified location before integrating it into the production recipe.
Native ARM64 media checks and an isolated two-executable Syft/Grype scan have
passed locally; these do not replace native AMD64 validation or a complete
final-image scan. In particular, the FFmpeg package note does not inventory
all separately maintained libraries statically linked by the supplier.
