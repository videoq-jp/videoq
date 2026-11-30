# Item15 local integration

## Stage 1: main + #1824

Fixed main c927c956465c72c22e1addf075e5cb36bdae49c3, merged #1824 head03cebfe469970c4f940728d8ef46f7107cb9719a into the dedicated local integration branch. Original seven branches remain unchanged. No GitHub merge, publication or deployment.

Resolved eight conflicts while retaining main magic-link authentication, OAuth document navigation, removed verification/check-email pages, article/Try content and tRPC11.29.7. Auth screens use react-router imports, including main's new OnpremLoginPage. Deployment aliases retain main's current on-prem page set. Main article/Try/locale files have zero stage1 diff.

Lock regenerated with Node26.13.1/npm12.2.3 without force/legacy-peer. Initial main lock retained stale workspace Router7 metadata and failed ERESOLVE; replacing workspace metadata with the merged manifest and removing only the two obsolete web Router7 entries allowed normal resolution. Existing version changes: web Router7.18.6→8.5.3; Workers types5.20261120.1→5.20261129.1 required by added Wrangler peer^5.20261127.1. 66 package entries added, two removed. Dedicated npm ci --ignore-scripts succeeded.

Initial auth tests/typecheck exposed OnpremLoginPage's old router-dom import; changing only that import fixed the failures. Auth5 files/27 tests, full131 files/1573 tests, web typecheck, changed-file eslint, SPA/RSC build and Node runtime21 tests all passed. Build warnings about directives, source maps and future native config loader remain warnings. This is stage1 only; no final stack, browser fidelity, deployed runtime or general performance acceptance.

Raw local logs: /tmp/videoq-integration-stage1-{lock,install,auth,auth-fixed,typecheck,typecheck-fixed,full,build,lint,runtime}.txt. Original failed runs retained. Shared builds/cache/fixtures were not operated.

## Stage 2: #1825

Merged fixed c44336f3162b0d3f2917aac02cf9a57f1cffa1d0 without conflicts. Main article and Try source remain unchanged; locale JSON adds only two pricing failure messages per language, preserving main's Try copy.

Fixed the diagnostic script's predictable shared /tmp write: output is beside the script, exclusive wx/mode0600. Built-document assertions remain unchanged. First execution verified22 documents; second returned EEXIST, actual mode600. Output was moved to /tmp/videoq-integration-stage2-artifact-check.json after verification, without replacing existing evidence.

Downloaded original CI coverage artifact15329846284 from run46310222903 (headc44336f3), matched added executable lines to coverage. All nine missing lines8,18,19,20,21,23,24,25,28 concern saved locale redirect and local anchor handling. New test exercises actual public-document listener with nested demo click, locale storage/cookie, signup analytics and external-link exclusion; only location navigation and analytics transport are observed via mocks. It does not prove real browser navigation. Full coverage confirms all9 lines executed. No threshold/exclusion or production behavior changes.

Related11 tests passed; related-only coverage command exited1 on global thresholds (retained, not acceptance). Full136 files/1585 tests succeeded, Lines94.61%/Branches85.89%, web typecheck/new-test eslint/SPA+RSC build all passed. Logs /tmp/videoq-integration-stage2-{related,full,typecheck,lint,build,safe-output,safe-repeat}.txt; original related coverage JSON retained separately. Local success does not claim remote CodeQL/Codecov resolution or final stack acceptance.

## Stage 3: #1830

Merged fixed c498cff26d19858c1253c63e446c376794811c2f. One content conflict in api.test.ts imports: retained main's signup analytics imports and RSC session-event imports, without removing either fixture/assertion set. Main magic-link API behavior remains; RSC logout notifies changing before signout and rechecks on failure. The conflict/plan was reported before resolution and accepted by engineering.

Related5 files/62 tests verify magic-link/signup analytics and logout/session notifications. Full142 files/1621 tests, web typecheck, API/test lint, SPA/RSC build and Node runtime34 tests succeeded. Lock delta is one acorn8.18.0 workspace devDependency metadata line, no package version change. Logs /tmp/videoq-integration-stage3-{related,full,typecheck,build,lint,runtime}.txt. Remote checks and final integration acceptance remain outstanding.

## Stage 4: #1833

Merged fixed a7380a7ca5b03c3a3aae2810bd658e95ad630bad without conflicts, including its additional browser comparison evidence. packages/trpc adds resource-id export, retaining main11.29.7. No lock delta. Main article/Try source unchanged.

Full150 files/1672 tests, web typecheck, SPA/RSC build, Node runtime37 and JS regression budget check succeeded. Video library static gzip JA149907/EN149809 B below150000; this is artifact aggregation, not transfer/CPU acceptance. Legacy shared/video-detail/admin targets remain unmet at this stage, despite their looser regression ceilings passing. Logs /tmp/videoq-integration-stage4-{full,typecheck,build,runtime,budget}.txt. No broad acceptance inferred.

## Stage 5: #1835

Merged fixed ab6fc3d262a844f9c6a0a8d7057fa84a7cb799a3 without conflicts or lock changes. Full165 files/1782 tests, web typecheck, SPA/RSC build, Node runtime39 and JS regression budget check succeeded. Course list static gzip JA149017/EN148519 B; video library149026/148928 B, each below150000. These remain build aggregation, not actual performance or UI acceptance. Logs /tmp/videoq-integration-stage5-{full,typecheck,build,runtime,budget}.txt.

## Stage 6: #1836

Merged fixed4db9ff4e885dada8d32c383af2f6fd53db061aee without conflicts. API and tests auto-merged, preserving main magic-link behavior with RSC CSV cancellation. No lock/article/Try source delta. Full193 files/2109 tests, web typecheck, SPA/RSC build, Node runtime42 and JS regression budget succeeded. Course detail static gzip JA178827/EN177893 B below180000. Logs /tmp/videoq-integration-stage6-{full,typecheck,build,runtime,budget}.txt. CSV API tests do not prove file-save completion; prior browser limitation remains.
