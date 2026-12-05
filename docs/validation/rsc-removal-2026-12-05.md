# Removal of the server-component experiment

Date: 2026-12-05. Tracking: #1922, #1923, #1924, #1925.

## Current architecture

The supported frontend is the Vite SPA plus build-time public-page prerendering.
Cloudflare serves it with `worker/index.ts`; the on-premises web image serves it
with nginx. The API remains the authorization and business boundary. See
[the current architecture](../architecture/browser-javascript.md) for commands.

The former runtime directories, entry points, framework configuration,
dependencies, fixtures and runtime/compatibility/performance scripts are removed
as part of this change. Shared SPA behavior is preserved independently of the
retired implementation. A source deletion alone does not prove deployment or
functional acceptance; verification results belong below.

## Historical-reference policy and inventory

Git history is retained. The following tracked evidence is intentionally retained
because it records how earlier decisions and measurements were reached. Its
commands, module paths and acceptance statements apply only to the revisions
recorded there. It is not an executable check or a deployment recipe for the
current project.

| Location | Reason for retention and interpretation |
| --- | --- |
| `docs/validation/browser-javascript-decision-2026-11-29.md` | Archived architecture decision, superseded by the current SPA architecture. |
| `docs/validation/rsc-runtime-2026-11-29.md` and same-name evidence directory | Original Node/workerd integration, compatibility, packaging and deployment observations. |
| `docs/validation/rsc-integration-item15-2026-11-30.md` | Recorded integration sequence and test results for the retired source. |
| `docs/validation/static-public-2026-11-29.md` and same-name evidence directory | Earlier public-page implementation and synthetic performance comparison; its request-time renderer is obsolete. |
| `docs/validation/server-dashboard-2026-11-29.md` | Dashboard implementation and acceptance history. |
| `docs/validation/server-library-fidelity-2026-11-30.md` | Historical library UI/interaction comparisons. |
| `docs/validation/server-course-list-2026-11-30.md` | Course-list implementation and gesture/history observations. |
| `docs/validation/server-course-detail-2026-11-30.md` | Course-detail implementation and browser observations. |
| `docs/validation/server-shared-course-2026-11-30.md` | Shared-course implementation and access/interaction observations. |
| `docs/validation/javascript-minimization-2026-11-29/` | Baseline and former compatibility data; original measurements must not be relabelled as current results. |
| `artifacts/server-course-detail-2026-11-30/` | Raw screenshots, logs, capture scripts and observations supporting the course-detail report. Root README marks the entire tree historical. |
| `artifacts/server-shared-course-2026-11-30/` | Raw shared-course/access/Flight test evidence and capture scripts. Root README marks the entire tree historical. |

Raw evidence retains original strings, filenames and capture scripts for
provenance. Those scripts are outside application/build/test/deploy inputs and
may refer to removed endpoints and modules; they must not be run as current
checks. No bulk replacement was made inside captured logs, JSON or source maps.
Other occurrences of `in-flight`, CORS, or ordinary server rendering refer to
independent concepts and are not removal targets. The `components.json` setting
`rsc: false` declares the UI generator's disabled mode and is not a runtime.

Current frontend and on-premises READMEs, the compose comment and build-alias
comment have been updated to describe SPA delivery. The architecture page links
to the archived decision explicitly rather than presenting it as a current plan.

## Deployment observation

On 2026-12-05, a read-only production check of `/__health/web` reported profile
`spa` and release `37d16563-b7af-4992-bdc4-aac8421bdf25`. The updated release checker
passed live HTML, CSP, JavaScript and rejected-Flight-request checks. This shows
the observed production release already serves the SPA; it does not assert that
this worktree has been deployed. No deployment or retained-asset deletion was
performed as part of that observation. Historical asset records are not an
instruction to remove live rollback assets.

## Verification requirements and results

The final change must establish all of the following with the actual resulting
source and build, rather than relying on the historical reports above:

- Clean dependency installation and dependency-graph inspection without the removed framework packages.
- Web type checking, lint, unit tests and normal production build.
- Worker tests and tests of affected JavaScript, retention and release scripts.
- On-premises build checks with marketing/billing pages disabled.
- Generated asset inspection for unintended framework manifests and transport code.
- Representative localized public pages, authentication, video menu/search/IME, course editing/sharing, playback and chat behavior.
- Browser network inspection showing no former component-transport requests.
- Full-repository residual-reference review using the historical inventory above.



### Results from this worktree

- `npm ci --ignore-scripts --no-audit --no-fund`: passed (2,121 packages installed). Install hooks were disabled; the production build subsequently succeeded. Local Node 26.13.1, npm 11.20.0 (repository packageManager declares npm 12.2.3).
- `npm ls react-server-dom-webpack @vitejs/plugin-rsc @react-router/dev --all`: empty; npm returns status 1 for the empty query. The removed packages also have no entries in package.json/lockfile.
- Web typecheck and ESLint: passed. Root `npm run test:lint`: 6 passed.
- Web full unit suite: 142 files / 1,638 tests passed. After the composition guard addition, toolbar/menu/library tests passed (26 tests), source typecheck and targeted ESLint passed.
- Normal production build: passed; repeated after the final toolbar change.
- Worker tests: 21 passed, 2 existing browser-only cases skipped (saved-language pricing hydration and injected-script Chromium policy).
- Affected retention, performance-server, nginx headers, CSP, JavaScript budget and public-document tests: 50 passed.
- Release-checker and Terraform release translation tests: 14 passed; release checker rerun after final cleanup: 5 passed, including bodyless obsolete-URL 404 responses.
- `VITE_DEPLOYMENT_EDITION=onprem npm run build --workspace @videoq/web` and `node apps/web/scripts/check-onprem-build.mjs apps/web/dist`: passed. Checker confirms no SaaS pages, public demo assets or remote font requests. Normal build was restored afterward.
- Final generated JS contains none of `viteRsc`, `react-server-dom`, `text/x-component`, `__vite_rsc`, `RSCHydratedRouter`, `RSCStaticRouter`. No component-transport manifests are emitted; `manifest.json` is the normal PWA manifest.
- Ego-browser verified the actual generated SPA with the loopback synthetic API: anonymous Japanese login; authenticated video library; course detail/player; management menu; populated edit dialog (cancelled); sharing dialog and public shared course; streamed chat answer; English pricing. These checks do not modify production data. Existing unit tests cover saves, authentication changes and playback lifecycle; browser checks did not claim real billing or real authorization integration.
- Browser CDP composition check on the final build: composing `k` kept `/videos` unchanged; committing `か` left exactly `か` in the input and navigated to `/videos?q=%E3%81%8B`. This is synthetic composition, not a physical OS IME test. #1920 remains a separate issue for physical IME/Safari validation.
- Browser Resource Timing inspection on representative library/course/shared/pricing/chat flows found no `.rsc` requests. No component transport code remains in the generated application.
- Residual review: application source and lockfile are clear. Remaining mentions are the historical evidence inventoried above, `components.json` disabled-generator configuration, and release-checker negative assertions that obsolete transport URLs return non-component 404 responses.
- `git diff --check`: passed.

No new deployment or live asset deletion was performed. The production observation above establishes that the active release already uses SPA; retained rollback assets may remain as inert operational history and are not inputs to the current source/build.

### CI budget follow-up

The first CI run exposed the library dependency budget at 438,006 gzip bytes
(limit 438,000). The IME draft now uses one nullable state instead of a redundant
state/ref pair. The final targeted suite passed (22 tests), production build
passed, and `npm run check:javascript --workspace @videoq/web` passed all regression
budgets (video-library 436,889 gzip bytes). Budget limits were not increased.

### Integration with the concurrent search fix

During CI, main merged #1921 (the independent #1920 IME fix). The merge retains
main's `VideoLibrarySearchInput` and its component/page tests; this branch's
intermediate toolbar implementation and duplicate test were dropped. The inert
client-boundary directive from the shared input was removed for the SPA-only
source. RSC LibraryControls and its tests stay deleted. The earlier budget and
browser observations above describe the pre-merge verification; the final merged
source is validated again below. Physical IME evidence from the concurrent work
is retained in `docs/verification/library-search-ime-1920.md` as upstream evidence.

Final merged-source results: upstream search-input, library page and menu suites
passed (28 tests); full web typecheck and lint passed; production build and all
JavaScript regression budgets passed (video-library 436,925 / 438,000 gzip bytes).

CI uses the repository-pinned Node 26.14.0, whose gzip accounting differed from
local Node 26.13.1. Re-running the same final artifact under 26.14.0 reproduced
438,011 bytes exactly. Removed the redundant native-event fallback (the explicit
composition state already guards the browser composition sequence, as in the
upstream implementation). With Node 26.14.0, search-input/page tests passed
(24 tests), production build passed, and every regression budget passed
(video-library 437,994 / 438,000). No threshold or gzip accounting was changed.
