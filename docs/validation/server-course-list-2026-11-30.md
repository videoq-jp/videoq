> Historical evidence: this report describes the retired server-component experiment at the revisions recorded below. It is not a current setup, test, deployment or acceptance procedure. See [the SPA architecture](../architecture/browser-javascript.md) and [the removal report](rsc-removal-2026-12-05.md).

# Server course list integration

Status: draft. Source `3df7dd10` connects Japanese and English course lists and isolated page resources to the RSC renderer. This is not completion of #1820 or the overall migration.

The original row presentation is shared with the legacy page. Owned rows retain DND pointer/keyboard sensors and up/down controls; joined rows remain outside owner ordering. Creation lazily imports the original modal and mutation. Initial and appended reads use request-local sessions and locale, return prepared rows, and preserve admission errors. Recoverable list outages retain the original notification and retry controls.

Actual Node rendering exposed a deferred-Flight-element bug that unit rendering did not cover. Prepared controls now traverse React children before cloning, allowing a deferred whole element to resolve/suspend. The normal SSR entry was restored after fixture-only diagnostics; no diagnostic logger is retained.

Validation under Node 26.13.1 / npm 12.2.3: final RSC build, typecheck and lint passed; nine focused unit files / 73 tests; 39 Node checks; 12 workerd checks plus the pre-existing pre-header HTTP disconnect TODO. The initial full application build passed before the prepared-element correction; the final correction was rebuilt through build:rsc and checked by typecheck. The full frontend unit suite has not been rerun at this integration.

The new course budget captures 24 owned rows and 24 immediately available sortable handles, plus initial Flight and discovery dependencies. Japanese is 192,508 B gzip and English 191,077 B, exceeding the unchanged 150,000 B private-route target. The initial closure has no forbidden Query/auth/translation/chart/conversion dependencies, but DND and repeated presentation still need reduction. The existing library routes remain below their cap in this capture. Do not accept this implementation on functionality alone or raise the target.

Remaining work: reduce initial DND/presentation cost while retaining the first pointer/keyboard gesture; implement and verify loaded-range retention across route history and locale changes; exercise mutation success/failure, focus and scroll using actual browser/RSC patches; measure CPU/transfer and run complete integration checks. Browser control remains handed to the user and was not resumed.

Evidence: `artifacts/server-course-list-2026-11-30/verification-initial.json` and `javascript-initial.json`. These are local synthetic/build/runtime checks, not production deployment or final visual acceptance.

## Shared prepared presentation

Source `18ada1c0` reuses button/icon and badge element identities within each server render, retaining per-course accessible labels and original button/row styles. The shared legacy presentation also supplies the same badge markup. Full application/RSC build, typecheck, changed-source lint, 25 focused tests, 39 Node checks and 12 workerd checks passed (one existing disconnect TODO remains).

The unchanged 24-row/24-handle capture falls from 192,508 to 165,584 B gzip Japanese and 191,077 to 165,026 B English. Initial Flight falls from 176,191 to 82,911 B Japanese; executable inline bodies from 191,323 to 93,143 B. These are synthetic accounting values, not browser CPU or production wire measurements. The 150,000 B target still fails and is not relaxed. DND's initial chunk is approximately 14.4 KB gzip; separating it must preserve the first gesture, keyboard interaction and cancellation.

Evidence: `javascript-shared-presentation.json` and `verification-shared-presentation.json` in `artifacts/server-course-list-2026-11-30/`. Browser acceptance, history/locale retention and complete frontend validation remain outstanding.

## Sensor attachment without replacing presentation DOM

The DND provider now renders sensor controllers separately from visible course rows. A per-mount DOM registry attaches existing list items and handles to useSortable, while original row markup and focus remain in place. Three focused unit files / eight tests pass, including the actual keyboard sensor save path and unchanged DOM identity/focus across sensor mounting/removal. Typecheck, changed-source lint, RSC build and 39 Node checks pass.

The engine remains eagerly imported in this preparation step. No new JavaScript reduction or browser gesture acceptance is claimed. Deferred loading must still buffer/replay the first gesture and correctly handle release, cancellation, navigation and loading failure. Source-bound evidence: `artifacts/server-course-list-2026-11-30/verification-detached-engine.json`.

## Pending first input lifecycle

Source `6fa5cad7` adds an owner-lifetime input buffer, with eleven focused tests, typecheck and lint passing. It retains pointer start/final-release coordinates and ordered keyboard movement/completion; cancels on Escape/Tab, pointer cancellation, focus/page departure, removed handles or disposal; rejects replacement of an already pending gesture. Handed-off work still observes owner disposal.

This buffer is not yet connected to deferred DND loading or sensor replay. It does not establish first-gesture acceptance or a smaller bundle. Public sensor integration, timeout/loading failure, completed-before-load gestures and real-browser pointer/touch behavior remain outstanding. Evidence: `verification-gesture-buffer.json` in the course artifact directory.

## Buffered keyboard handoff

Source `0e5de51d` passes buffered keyboard events to the real sortable sensor through public DOM events. A context-specific cancellation code cleans up that engine when its ordering route unmounts, without dispatching a page-wide Escape. Focus/visibility/owner-lifetime checks guard replay. Nine focused tests pass, including a completed-before-handoff Space/ArrowDown/Space producing exactly one save, disposed-owner rejection, focus-loss cancellation and sensor removal on navigation. Typecheck, changed-source lint, RSC build and 39 Node checks pass.

This does not enable deferred module loading, implement pointer handoff or prove real-browser behavior. No new budget result is claimed. Evidence: `artifacts/server-course-list-2026-11-30/verification-keyboard-replay.json`.

## Buffered pointer handoff

Source `e3cfb643` adds a public SensorProps-based pointer bridge. Unbuffered input delegates to the original PointerSensor. Completed buffered input passes start/move/end through actual DND collision handling, while held input resumes the standard sensor. Deferred release, newer native coordinates, cancellation, handle removal and owner lifetime are guarded. The buffer retains whether the 8-pixel activation distance was ever crossed, including returning near the start. Released replay disables additional auto-scroll.

Four focused unit files / 31 tests, typecheck, changed-source lint, RSC build and 39 Node checks pass. Pointer tests use synthetic DOM events and geometry; they do not establish physical pointer/touch, scrolling or browser fidelity. Deferred engine loading remains disabled, no fresh bundle result is claimed, and full-suite/Worker/native acceptance for the final integration is still outstanding. Evidence: `artifacts/server-course-list-2026-11-30/verification-pointer-replay.json`.


## Deferred engine integration with original presentation

Source `25d404109fa45fa3cdf865ca235833ae20c0deae` enables interaction-only DND loading. The per-owner loader buffers first input, preserves the existing row/handle DOM, and handles completed or held pointer input, keyboard sequences, timeout, load failure/retry, StrictMode and stale/hidden owners. Existing DND sensors and geometry remain in use. Creation dialogs also retain the original component behind an interaction boundary.

Immutable title presentation is shared within each server render; names and descriptions remain escaped React text. Five course icon comparisons and the search icon comparison match the original Lucide SVG output exactly. The title button test checks original classes/markup and HTML-like text. These checks establish those specific markup contracts, not full browser visual parity. A leftover Lucide client reference from the library toolbar's default Search icon was removed by sharing the original static SVG, rather than changing the visible design.

The 24-row course capture is JA 148,787 B / EN 148,282 B gzip, down from initial 192,508 / 191,077 B. The integrated library is JA 148,978 B / EN 148,879 B; dashboard 145,333 / 144,271 B. All six remain below their unchanged 150,000 B target. Initial course closures prohibit DND/engine/replay modules; course and library prohibit Lucide as well as the existing heavy dependencies. All regression checks pass. Shared course, detail and admin still exceed final targets and remain work to do. These are build accounting values, not observed browser wire or CPU measurements.

Full unit coverage passes 168 files / 1,820 tests (lines 95.44%, branches 85.48%), plus typecheck, lint, full application/RSC build, 16 JS policy tests, Node 39 and Worker 12 with the existing HTTP/1 cancellation TODO. The first full suite exposed an incorrect test expectation that inserted whitespace between adjacent original title spans; the assertion was corrected to the actual original markup. Parallel lint/typecheck encountered temporary files produced by the ESLint configuration test; both passed after the unit suite finished. No production rules or assertions were disabled.

Final original-screen comparison in Japanese/English and desktop/mobile, physical pointer/touch/scrolling, history/BFCache/locale range behavior and same-condition transfer/CPU measurement remain outstanding. Browser control remains with the user; no new browser run was performed. Keep the PR Draft and the parent issue acceptance incomplete. Evidence: `verification-deferred-engine.json` and `javascript-deferred-engine.json` in the artifact directory.


## Course range across route unmounts

Source `72b0d01fa74d5afdd008491bb79e453310b28189` extends the root's document-local, verified-owner history provider with a separate course store. On a same-owner return, contiguous accepted owned/joined rows are restored while each previously loaded page is fetched once. The cache stores prepared rows/count only, is keyed by subject and localized resource action, expires after five minutes, and is discarded on verified owner changes. Library history retains its separate storage and existing tests. Pending unaccepted rows and late responses are excluded; failed refresh preserves prior rows for retry; a fresh first-page end removes continuation.

Eight new course history cases join the six existing course cases and twenty library cases (34 focused tests). The new back-navigation test failed before the implementation because added rows disappeared, then passed with cached rows visible during a delayed refresh. Full unit suite passes 168 files / 1,828 tests, plus typecheck, lint, full application/RSC build, Node 39 and Worker 12 with existing HTTP/1 TODO 1. Initial course gzip remains JA 149,031 B / EN 148,535 B, library 149,048 / 148,953 B and dashboard 145,386 / 144,328 B, all below unchanged 150,000 B. Remaining heavy routes still fail their final targets.

Initial PR CI [46309671529](https://github.com/videoq-jp/videoq/actions/runs/46309671529) passed frontend unit, build and type/lint jobs but failed two landing Storybook interactions: obsolete `details`/`summary` queries remained after restoring the original audience button UI. Public source `c44336f3` updates the tests to assert button pressed states, old panel removal, active heading and FAQ behavior; equivalent fix `cbd0a657` is included here. Public unit tests (7), typecheck and changed-story lint pass. The corrected stories have not run locally because browser control remains with the user; remote CI after push must establish their browser result.

Memory-router tests establish only the stated route lifecycle behavior. Real browser history/scroll/BFCache, final appearance comparisons, physical input and performance acceptance remain pending. Evidence: `verification-history.json` and `javascript-history.json`.


## Course history CI acceptance

[CI 46310284439](https://github.com/videoq-jp/videoq/actions/runs/46310284439) completed successfully for source `b319fd35428b71a7be82cfa9ed4ca458f4070667`. The actual PR merge checkout was `fa1348dd1c79d7eb8c6df75dc5cc4515f2a09694`; both source and checkout have Git tree `c7f763a4f7c4f0b7128b5b7d7c133618e61a29eb`. Frontend build, unit tests, type/lint, Storybook and all other selected CI jobs succeeded. Chromium Storybook passed 66 files / 866 stories, confirming the corrected landing interactions pass in that suite.

This supersedes the pending remote-CI result above for this source. It does not establish a final same-data original/RSC visual comparison, physical touch/drag, browser history/scroll/BFCache or CPU/wire measurements, and does not certify subsequent course-detail source. Keep the overall acceptance and Draft status incomplete. Evidence: `artifacts/server-course-list-2026-11-30/ci-46310284439.json`.
