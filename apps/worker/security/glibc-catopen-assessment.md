# glibc catopen assessment (CVE-2026-146837)

[CVE-2026-146837](https://www.cve.org/CVERecord?id=CVE-2026-146837)
([GLIBC-SA-2026-0035](https://sourceware.org/git/?p=glibc.git;a=blob_plain;f=advisories/GLIBC-SA-2026-0035;hb=HEAD),
[sourceware bug 35137](https://sourceware.org/bugzilla/show_bug.cgi?id=35137)) is a directory
traversal in `catopen()`. It accepts `LANG` values that contain `/` or equal `..`, so a crafted
message catalog can be loaded from any path. CVSS 3.1: `AV:L/AC:H/PR:L/UI:N/S:U/C:H/I:H/A:H` (7.0).
The attacker must be able to set `LANG` for a program that calls `catopen()`.

Wolfi has no fixed glibc yet: the Wolfi secdb lists no fix for this CVE, and the newest package
on 2026-12-19 is `glibc-2.44` `2.44-r38`. The statement is in `glibc-catopen.openvex.json`,
with justification `vulnerable_code_not_in_execute_path`.

## Evidence (2026-12-19, linux/amd64, `glibc-2.44` `2.44-r38`)

The image was built from `apps/worker/Dockerfile.onprem` (target `runtime`, `wolfi-base` digest
`sha256:08fde33c…`), and its whole file system was exported and checked:

| Check | Result |
|---|---|
| `nm -D --undefined-only` on every ELF file (189 files) for `catopen`, `catgets`, `catclose` | no file imports them |
| `file` on every ELF file | no statically linked executable |
| `grep -rlaw catopen` over the whole file system | only `/usr/lib/libc.so.6`, which defines it |
| `catopen`, `catgets` or `ctypes` in `apps/worker` source | not used |

`catopen()` is present in `libc.so.6`, but nothing in the image calls it. Its name appears
nowhere else, so it cannot be resolved through `dlsym` or Python `ctypes` either.

The worker also runs as `10001:10001`, the image sets no `LANG`, and requests cannot set
the process environment. The justification does not rely on these points.

## Re-check (2026-12-22)

The checks above were repeated on linux/arm64 builds of both images that use this statement
(`apps/worker/Dockerfile.onprem` target `runtime` and `apps/inference/whisper/Dockerfile`, same
`wolfi-base` digest), and the expiry was moved to 2027-01-05.

| Check | worker | Whisper |
|---|---|---|
| `glibc-2.44` in the image | `2.44-r38` | `2.44-r38` |
| ELF files checked | 190 | 339 |
| ELF files importing `catopen`, `catgets` or `catclose` | none | none |
| Statically linked executables | none | none |
| Files containing the word `catopen` | only `/usr/lib/libc.so.6` | only `/usr/lib/libc.so.6` |

The newer check also found that `2.44-r38` already carries the fix. Wolfi's `glibc-2.44.yaml`
(epoch 38) builds glibc `release/2.44/master` at `ee48e27846ae`. That commit already contains
upstream `cea36da5af` ("CVE-2026-146837: catgets: Restrict path traversal in catopen (bug 35137)"),
which falls back to the `C` locale when `LANG` contains `/` or `..`. A probe in the pinned
`wolfi-base` (amd64 and arm64) confirmed it: with `NLSPATH=/tmp/t/%L`, `catopen()` with
`LANG=evil/x` did not open the existing `/tmp/t/evil/x` and failed with `ENOENT`. With
`LANG=plain`, it opened `/tmp/t/plain`. The Wolfi secdb does not yet record `2.44-r38` as fixed,
so the scanner still reports the CVE. The statement stays until the secdb or a newer build
clears the finding.

## Re-check (2026-12-22, second pass)

Rebuilt both images from main (no runtime-stage changes since the first pass) and
repeated the checks: glibc `2.44-r38`, worker 190 and Whisper 339 ELF files, none import
`catopen`/`catgets`/`catclose`, none static, and only `/usr/lib/libc.so.6` contains
`catopen`. The Wolfi secdb now lists CVE-2026-146837 as fixed in `glibc-2.44` `2.44-r38`, the
version already in both images. The grype DB (built 2026-12-22T06:20Z) still reports it, so the
statement stays until a newer grype DB clears the finding. Then remove the statement, this file
and the policy entries; no base-image change is needed. The expiry moved to 2027-01-05T14:00Z
(14 days from this re-check).

## Scope, review and removal

- Only `glibc-2.44` `2.44-r38` (x86_64 and aarch64) is covered. Any other version is reported again.
  The checks above ran on x86_64; the aarch64 image is built from the same Dockerfile and packages.
- The assessment expires on 2027-01-05T14:00Z, enforced by the `expiresAt` of
  `apps/worker/security/grype.json` and tracked in issue #2182.
- Re-run the checks when anything that ships ELF files changes in the runtime stage:
  a new apk package, the Python version, FFmpeg or the Python dependencies.
  Also re-run them if code starts to call `catopen` or `catgets`.
- When Wolfi ships a fixed glibc, update the `wolfi-base` digest in `apps/worker/Dockerfile.onprem`,
  then remove the statement, this file and the policy entry.
