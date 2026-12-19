# glibc catopen assessment (CVE-2026-146837)

[CVE-2026-146837](https://www.cve.org/CVERecord?id=CVE-2026-146837)
([GLIBC-SA-2026-0035](https://sourceware.org/git/?p=glibc.git;a=blob_plain;f=advisories/GLIBC-SA-2026-0035;hb=HEAD),
[sourceware bug 35137](https://sourceware.org/bugzilla/show_bug.cgi?id=35137)) is a directory
traversal in `catopen()`. It accepts `LANG` values that contain `/` or equal `..`, so a crafted
message catalog can be loaded from any path. CVSS 3.1: `AV:L/AC:H/PR:L/UI:N/S:U/C:H/I:H/A:H` (7.0).
The attacker must be able to set `LANG` for a program that calls `catopen()`.

The on-prem worker runtime image uses wolfi `glibc-2.44` `2.44-r35`. Wolfi has no fixed
package yet (the secdb lists no fix for this CVE; the latest package checked on 2026-12-19 was `2.44-r38`).

## Evidence (2026-12-19, linux/amd64)

The image was built from `apps/worker/Dockerfile.onprem` (target `runtime`) and its file system
was exported. Each check ran over the whole file system:

| Check | Result |
|---|---|
| `nm -D --undefined-only` on every ELF file (189 files) for `catopen`, `catgets`, `catclose` | no file imports them |
| Statically linked executables (`file`) | none |
| `grep -rlaw catopen` over the whole file system | only `/usr/lib/libc.so.6`, which defines it |
| `catopen`, `catgets` or `ctypes` in `apps/worker` source | not used |

`catopen()` is present in `libc.so.6`, but nothing in the image calls it. Its name appears
nowhere else, so it cannot be resolved through `dlsym` or Python `ctypes` either. The
justification is `vulnerable_code_not_in_execute_path`
(`apps/worker/security/glibc-catopen.openvex.json`).

The worker also runs as `10001:10001` and does not take `LANG` from requests, but the
assessment does not rely on that.

## Scope and expiry

- The statement names only `pkg:apk/wolfi/glibc-2.44@2.44-r35?arch=x86_64&distro=wolfi-20230201`.
  Any other glibc version or architecture is reported again.
- `apps/worker/security/grype.json` expires on 2027-01-18. This also brings forward the review
  of the FFmpeg filter assessment in the same policy.
- Re-run the checks above when anything that ships ELF files changes in the runtime stage:
  a new apk package, the Python version, FFmpeg or the Python dependencies.

When wolfi ships a fixed glibc, update the `wolfi-base` digest in `apps/worker/Dockerfile.onprem`,
remove this statement and this file, and restore the policy expiry that the FFmpeg assessment needs.
