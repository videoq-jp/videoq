# 2026-12-09 renewal of the upstream vLLM applicability assessment

The assessment for `vllm/vllm-openai@sha256:91ee972a…` (v0.33.0) was due to expire at `2026-12-10T21:05:42Z`. After that, every CI run that inspects the upstream vLLM image would fail closed. This change re-reviews the existing evidence and renews the window. It is not an image upgrade.

New window: reviewed `2026-12-09T04:54:46+00:00`, expires `2026-12-30T04:54:46+00:00` (21 days; the evaluator allows at most 30).

## What was re-checked

1. **Fresh scan.** Merge-queue CI run [48224010143](https://github.com/videoq-jp/videoq/actions/runs/48224010143) (2026-12-09, after the December 9 follow-up review) inspected the unchanged image digest with the current vulnerability database, with native inventory and actual-image runtime probes. Replaying its raw scan and ten freshly rendered Helm profiles against the renewed policy: 1,226 HIGH/CRITICAL findings assessed, **0 unassessed**. The audio overlay has 0 blocking findings.
2. **Kernel primary records.** All 319 rows in the exact kernel reviews (`kernel-20261126/1127/1202/1203/1205/1209`) were re-fetched from the latest CVEProject commit `70596123da4ab05ad5bd1104629ee031c2ed4299`: all are still `PUBLISHED`, and every affected-program-file list is unchanged. The stored records remain pinned to their original source commits.
3. **Older kernel records.** All 406 records in `kernel-cve-review.json` are still `PUBLISHED` with unchanged affected files. Two list an internal header whose name matches an exported header: CVE-2026-74582 (`include/linux/netdevice.h`) and CVE-2026-98993 (`include/linux/mount.h`). Their fixes (torvalds/linux `03390aa32e66`, `e2c6d3262166`) change only `LL_RESERVED_SPACE[_EX]`, `hard_header_len`/`needed_headroom`, and `MNT_UMOUNT`/`MNT_LOCKED`/`MNT_SYNC_UMOUNT`. None of these symbols exists in the v6.8 UAPI `netdevice.h` or `mount.h` that the package exports, so the original not-affected conclusion stands.
4. **FFmpeg, native codec and audio records.** All 49 CVEs in `masked-ffmpeg-*`, `native-codec-cve-review.json` and `audioAssessments` are still `PUBLISHED`. Their mitigations (masked directories, codec/protocol guard) are proven by the runtime probes on every CI run, and those probes passed in the run above.
5. **Upstream fixes.** PyAV 19.0.2 is still the latest release, so the audio overlay mitigation still applies. vLLM 0.35.0 is available; upgrading from v0.33.0 needs GPU qualification (#1806) and is a separate change.

## Changes

- `runtime-assessment.json`: new `reviewedAt`/`expiresAt`, plus the updated SHA-256 of each renewed review file.
- Seven additional review files (`kernel-20261127/1202/1203/1205/1209`, `masked-ffmpeg-20261127/1128`): `reviewedAt`/`expiresAt` set to the renewed window. Rows, records, inventories and hashes are unchanged. The evaluator requires these to match the policy expiry.
- `check-vllm-applicability.test.cjs`: tests that evaluated production reviews at their original dates now use a time inside the current window, derived from the policy. Expiry tests use the instant after the window. The historical masked-FFmpeg fixture keeps the policy window that applied to its evidence.

No scanner finding, assessment group, runtime probe, mask, audio policy or chart restriction changes. The evaluator code is unchanged. This assessment still says nothing about the host kernel or GPU driver.

## Verification

- `node --test .github/scripts/check-vllm-applicability.test.cjs .github/scripts/check-vllm-scan.test.cjs .github/scripts/onprem-upstream-security.test.cjs`: 41 passed.
- Replay of run 48224010143 with the renewed policy: 1,226 assessed and 0 unassessed at 2026-12-11 and at 2026-12-29. It fails closed ("Assessment expired or invalid") at 2026-12-31.
