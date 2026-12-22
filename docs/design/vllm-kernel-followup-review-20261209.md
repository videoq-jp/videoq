# 2026-12-09 follow-up: exact kernel-header assessment

On-prem Validation run [48193274337](https://github.com/videoq-jp/videoq/actions/runs/48193274337), attempt 1 (PR #1957, head `4e2625260a2f8f826c054408c217a3054889844a`), stopped on 13 unassessed upstream vLLM findings (all High). All identify `linux-libc-dev` version `6.8.0-147.147` and were newly published after the 2026-12-05 release review. The image digest, OS packages and header inventory are unchanged.

## Evidence and scope

The workflow artifact [16233532386](https://github.com/videoq-jp/videoq/actions/runs/48193274337/artifacts/16233532386) has archive SHA256 `6a2b167719873ae35b1816ccb35febf9651aa8fae5e178cbb3ddc5a708685162` (GitHub artifact metadata). Its actual-image native inventory equals the previously reviewed header inventory (`65849a78…`, 990 files): exported headers and package documentation only, no kernel binaries or modules.

`apps/inference/vllm/security/kernel-20261209-review.json` retains all 13 published primary CVE records from immutable CVEProject commit `40b476fa6420e1efb37f101dea0c8944fbf617ef`, with source URLs/hashes, affected paths, scanner identities and locations. Every affected path is a kernel implementation file (`drivers/`, `fs/`, `kernel/`, `net/`, `sound/`); none is a UAPI file or collides with an exported header. The assessment applies only to this exact user-space package and workload and says nothing about the host kernel, which operators must maintain separately.

No scanner findings are removed. Image digest, runtime probes, native masks, audio checks, production chart restrictions and assessment expiry `2026-12-10T21:05:42.246607+00:00` remain unchanged. Unknown CVEs, aliases, versions or locations cannot inherit this review, and it may not overlap any earlier kernel review.

## Verification

- Added failing regression tests first (exact primary evidence missing), then the evaluator change.
- Applicability and scan unit tests: 32 passed, including evidence/hash/count, inventory, identity/location and expiry rejection.
- Replayed the workflow's raw image scan with its native inventory/runtime probes and ten freshly rendered Helm profiles: 1,226 assessed findings (1,213 before), zero unassessed. Audio assessment unchanged with zero blocking findings.
- The overall vLLM assessment expires on 2026-12-10T21:05Z; renewing it requires a separate full re-review. Issue #1806 GPU qualification remains outstanding.
