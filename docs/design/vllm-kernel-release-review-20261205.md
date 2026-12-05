# 2026-12-05 release gate: exact kernel-header assessment

On-prem Release [47524937934](https://github.com/videoq-jp/videoq/actions/runs/47524937934), attempt 1, source `4b74c90b710d1ed8417c5cabff0ef7fa967f26c4`, stopped on 42 unassessed upstream findings (38 High, 4 Critical). All identify `linux-libc-dev` version `6.8.0-147.147`. API/Web OpenSSL image checks passed separately; Cloud CD completed and public SPA/health/readiness checks passed. The on-prem signed release has not completed.

## Evidence and scope

The native workflow artifact [15934937847](https://github.com/videoq-jp/videoq/actions/runs/47524937934/artifacts/15934937847) has archive SHA256 `a2a929b0dc2506bba39468afe85dbe65be8b2cfc6f7f98b07e809737332c5666`, independently matched to GitHub artifact metadata. Its actual-image native inventory equals the previously reviewed header inventory. The inventory verifier requires no kernel binaries/modules, only nonexecutable exported headers and package documentation, and exact file hashes.

`apps/inference/vllm/security/kernel-20261205-review.json` retains all 42 published primary CVE records from immutable CVEProject commit `7d33369aa49597b7f48ce3d84ba29f4c024e7a22`, their source URLs/hashes, affected paths, scanner identities and locations. Each record's affected implementation/test path is absent from the package; none identifies a UAPI file or collides with an exported header. The assessment applies only to this exact user-space package and workload. It says nothing about the host kernel, which operators must maintain separately.

No scanner findings are removed. Image digest, runtime probes, native masks, audio checks, production chart restrictions and assessment expiry `2026-12-10T21:05:42.246607+00:00` remain unchanged. Unknown CVEs, aliases, versions or locations cannot inherit the new review. Reverting this change restores the blocking gate; it does not modify already deployed data.

## Verification

- Added failing regression before evaluator change: exact primary evidence missing.
- Applicability and scan unit tests: 30 passed, including evidence/hash/count, executable content, inventory, identity/location and expiry rejection.
- Replayed the trusted workflow's raw image scan with its native inventory/runtime probes and ten freshly rendered Helm profiles (Helm 4.3.1): 1,213 assessed findings, zero unassessed findings. The original audio assessment had zero blocking findings and its policy is unchanged.
- This replay uses existing native workflow evidence; it is not a new actual-image run or GPU/model qualification. A new CI and regular on-prem release must independently run before publication is considered complete. Issue #1806 GPU qualification remains outstanding.
