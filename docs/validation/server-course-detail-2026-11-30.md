> Historical evidence: this report describes the retired server-component experiment at the revisions recorded below. It is not a current setup, test, deployment or acceptance procedure. See [the SPA architecture](../architecture/browser-javascript.md) and [the removal report](rsc-removal-2026-12-05.md).

# Course detail Server preparation

Source `8569a996c83b09f6c17def9cfdbbb9145faa3509` is based on course list source `b319fd35`. It prepares the next migration; the detail route still uses its existing client page. No detail-screen migration, reduced initial JS or browser fidelity is claimed yet.

## Implemented

`courseDetailData` validates/canonicalizes the localized numeric resource URL before API access, verifies the request session, batches account/course reads and memoizes them inside the request scope. It retains existing access-role presentation logic, API video ordering and the first selected video. Admission/missing/revoked statuses remain 401/403/404/410; upstream outages become sanitized 503 metadata rather than a successful empty course. A returned course ID must match the URL. Only a title is exposed by the loader helper; private descriptions, video arrays and sharing tokens remain in the server model.

The existing `ViewerHeader` now delegates its unchanged header/span/heading/action markup to `ViewerHeaderView`. Locale-aware navigation still lives in the existing wrapper. Server presentation can supply its own prepared brand link without importing the client translation/navigation provider. No layout, classes, labels or original controls were intentionally changed.

## Verification

- New detail cases: 27. Detail plus existing list preparation: 45 cases in 2 files.
- Course detail, video detail, sharing consumers plus the same detail cases: 131 cases in 4 files. These counts overlap.
- Typecheck, changed-source lint, full application/RSC build and existing route regression budgets pass.
- Independent dependencies were installed in this isolated worktree with pinned Node 26.13.1 / npm 12.2.3. No browser was opened and no primary-worktree build was performed.

## Remaining implementation and acceptance

Connect the Server route only once its initial presentation and necessary Client controls compose correctly. Preserve the original fullscreen viewer, responsive panels, selected playback and seeking, learning details, chat/history permissions, owner/member actions, course/video edits, sharing, participant/library/dashboard dialogs and drag/keyboard behavior. Reuse original presentation and interaction components rather than replace their design.

The initial route should send only necessary prepared elements/values to Client boundaries; full course records must not simply move from loader data into a page-wide Client component. Authentication, mutation authority and delayed-response ownership must remain enforced through the existing API and root session boundary. Interaction-only dependencies, no duplicate initial fetch, mutation refresh and route return/locale behavior need integration evidence.

This preparation has no new full-unit-suite, Node/Worker route or current-source CI acceptance claim. Final same-data Japanese/English desktop/mobile comparisons, physical input, real history/BFCache and same-condition browser transfer/CPU measurements remain unproven. Evidence: `artifacts/server-course-detail-2026-11-30/verification-preparation.json`.


## Shared original video row and badge

Source `6df10ed6ca7cf9ab5066c38679af8a0d8d23379a` extracts `CourseVideoRowView` / `CourseVideoTitleView` from the original sortable row, preserving its selected/dragging classes, title button, badge placement and action slots. The existing `SortableVideoItem` still provides the original sensor refs/listeners, transform/opacity, click selection and removal wrapper. The wrapper continues to stop propagation during pending removal, preserve keyboard focus semantics and disable dragging for mobile/member/pending states. `StatusBadgeView` contains the same badge colors/sizes/classes while the original wrapper supplies its translated label. This enables prepared Server presentation without requiring translation or DND hooks in the view factories.

Existing course detail consumer tests (47) and full unit coverage (169 files / 1,855 cases; lines 95.48%, branches 85.54%) pass. Typecheck, changed-source lint and full application/RSC build pass. All existing regression budgets pass; dashboard, library and course list remain under unchanged 150,000 B targets (course JA 149,022 / EN 148,523 B; library 149,039 / 148,941 B). This does not establish any detail-route JS reduction. A subsequent merge `a952af64bf88b45b026ec54a269acefaa7409c78` adds only the verified course-list CI documentation; its diff was checked to contain docs/artifacts only.

Remote Storybook/current-source CI, final original-vs-RSC rendering and physical input remain outstanding. No browser control was taken locally. The Server detail route is still unconnected and all integration tasks above remain. Evidence: `verification-shared-presentation.json` and `javascript-shared-presentation.json`.


## Selection lifetime and stale playback

Source `08b71d6463e53cbeba971f71366aaad51b134794` moves selection state into `useCourseVideoSelection`, which consumes only a scope and video IDs. The existing page still owns its legacy query, and the future Server controller can reuse this state without storing full video records. Automatic choice retains its original behavior across reorder and temporary empty data; scope transitions create a new lifetime even when the previous scope string is revisited.

A new real-page regression test fails against preparation source `a49647e1`: choose video 2, begin its removal, choose video 3 while the mutation is pending, then finish removal. The previous closure cleared the newer choice and returned to the automatic video. Conditional clearing now checks the current requested ID and lifetime; video 3 and its media source remain selected. Old callbacks cannot change selection after scope changes.

`useVideoPlayback` accepts that optional lifetime, drops cross-lifetime pending seeks, masks prior YouTube targets and ignores unmounted/old-lifetime callbacks. Same-course retained citation callbacks read the committed selected ID before deciding whether to seek or switch, so an old closure cannot seek the currently mounted wrong video. Existing callers without a supplied scope retain normal seeking behavior, with unmount protection.

Focused consumers/hooks pass 5 files / 121 cases; full coverage passes 170 files / 1,868 cases (lines 95.50%, branches 85.59%). Typecheck, changed-source lint and full application/RSC build pass. Existing regression budgets pass; course JA 149,017 / EN 148,515 B, library 149,036 / 148,940 B and dashboard 145,379 / 144,320 B remain below unchanged 150,000 B targets. These are existing-route accounting values, not detail migration or browser performance evidence.

Preparation [CI 46311549476](https://github.com/videoq-jp/videoq/actions/runs/46311549476) succeeded for `a49647e1e7d2163cfe2b9b0ec8ff6ca581c8ba79`, with Chromium Storybook 66 files / 866 stories passing. Actual checkout `6de66017af5ec82c0373dc58c403c4a0f548b1bf` and source share tree `72120cfe9a66fe66d7b0fdbfd20efb376f63b39b`. It does not certify this later selection source. New-source CI, real media/physical input, final appearance, history/BFCache and Server route integration remain outstanding. Evidence: `verification-selection.json`, `javascript-selection.json`, `ci-46311549476.json`.


## Selected-video Flight resource

Source `e9b9e12b063f3f6b74756dd5a84beffeedc288a9` registers Japanese/English `/videos/courses/:id/_selection` resources outside the application layout. The request supplies view/request UUID-shaped tokens and a video ID. The protected course API and request session remain the authority; the selected ID must occur in the returned course videos. A missing selection returns safe 404 data, outages safe 503 data, and API 401/403/410 remain admission failures. Fullscreen Viewer presentation does not need account profile fields, so the current detail model now reads only the verified session and course. The historical account-batching receipt above remains evidence of that earlier source, not the current read contract.

The resource returns echoed identities, verified subject, playback ID/source type and prepared native media, heading and overview elements. It does not return full course/video records, sharing tokens, transcript or unused provider metadata. Native controls, iframe attributes, missing-file/empty placeholders and overview classes remain the original presentation; the existing client components now share their heading/overview factories. File URLs retain the existing relative/API-origin/absolute signed-URL contract.

Focused unit tests pass 3 files / 54 cases; full coverage 172 files / 1,895 cases (lines 95.49%, branches 85.81%). Typecheck, lint and full application/RSC build pass. Real Node checks pass 40 cases and workerd 13 with the existing HTTP/1 cancellation TODO 1. Both locales verify isolated Flight matches, private/no-store, one session plus one course read without account reads, missing selection, outage, denial and login return cleanup. The first native tests incorrectly expected a direct 302 for Flight; the tests now separately assert the established 202 encoded Flight redirect and the actual 302 document redirect. No production redirect behavior was changed to satisfy that assertion.

All existing regression budgets pass. Course list JA 149,130 / EN 148,628 B, library 149,137 / 149,038 B and dashboard 145,491 / 144,426 B remain under unchanged 150,000 B targets. Three heavier routes still exceed final targets. This is not detail migration or browser execution evidence.

Previous [CI 46312478603](https://github.com/videoq-jp/videoq/actions/runs/46312478603) succeeded for `b0325dbf1538753fa57730516aeea7d413211467` (Chromium 66 files / 866 stories). Actual checkout `57a72bf44af21a054fe2f5234f1276f054303f9d` and source share tree `942b00d4e0e01a2051789c7dcd464f5ea39d54e2`; it does not certify this later resource. Main viewer Server rendering and its selected-view controller are still unconnected. Client response identity/race handling, physical input, same-data appearance, BFCache and browser performance remain outstanding. No local browser control was taken. Evidence: `verification-selection-resource.json`, `javascript-selection-resource.json`, `ci-46312478603.json`.


## Prepared-media selection controller

Source `a20703c69d2f669970c83841913bd99c00c879de` adds a Client controller around the existing prepared native media, heading and overview. Initial media needs no additional request. Real-router tests cover matching owner/course/video/view/request identities, rapid changes, late replies, timeout and retry, missing membership and changed owner/course/locale. Correlation tokens use crypto.getRandomValues; server authorization remains independent.

Native DOM bindings carry selected ID and lifetime. Old cleanup cannot clear a newer binding; hidden containers cannot consume pending autoplay. Removed videos lose pending seeks. Reordering the server default retains the initial native element and its currentTime. Disabling unmounts and pauses media and cancels pending citation playback; position retention across disable/resume is not claimed.

Focused checks pass 34 cases; full coverage passes 173 files / 1,920 cases (lines 95.57%, branches 85.93%). Typecheck, full lint, full build, Node 40 and Worker 13 pass, with the existing Worker cancellation TODO 1. Worker browser hydration was disabled. Unchanged JS gates pass: library JA/EN 149,148/149,051 B, course list 149,131/148,632 B, dashboard 145,495/144,433 B. Three heavier routes still miss final targets.

Main Server viewer and root admission wiring remain incomplete. This controller is not yet imported by a production Server page, so budgets do not measure its eventual page cost. Original full controls/dialogs/chat/QA, responsive appearance, actual playback, history/BFCache and browser CPU/transfer still need integration and verification. No browser control resumed. Evidence: verification-selection-controller.json.


## Original viewer frame and tabs

Source `5cd1d5abb989020e57f67d2553be9ca42e0a5cc4` extracts ViewerPlayerFrameView and PanelTabsView from the existing components. The legacy viewer already consumes both shared views. Collapse state, useId, translation and keyboard focus stay in the existing wrappers; the Server-capable views accept prepared slots/labels/icons and optional tab events. The frame keeps the media subtree mounted when collapsed. No viewer redesign is intended.

A one-off comparison imported the original two modules from main `f6b9bb3e6db7248e1b36d252155c2f0907c7f90b` and rendered identical fixtures against both versions. Five cases / nine exact static HTML comparisons passed, including frame expansion, every desktop/mobile tab selection and overview/QA tabs. Original classes, SVG and ARIA output matched. Temporary reference modules/tests were removed. This is component-level static markup evidence, not browser/whole-viewer acceptance. The permanent keyboard test covers wrapping arrow keys, Home/End, focus, ARIA relationships and mobile-to-desktop fallback. Focused page/frame/tab tests pass 3 files / 50 cases; typecheck, lint, full build and unchanged JS regression gates pass. The earlier 1,920-case coverage result belongs to the prior controller source, not this extraction. Main Server viewer integration remains incomplete. Evidence: verification-shared-viewer-frame.json.


## Root admission and paused native media

Source `846c4726bf39a7cc47e803b831958a97efe6f4eb` connects CourseSelection to the real root SessionBoundary through a small Client context. Blur/pagehide, session checking, hidden documents, expiration and a mismatched verified owner prevent selection controls and response admission. A snapshot committed while hidden cannot enable controls merely on becoming visible: visibility invalidates readiness before notifying the external-store subscriber, and a fresh committed check is required. This is a UI lifecycle signal; protected Server resources still authorize every read. Standalone controllers outside a root provider retain their existing enabled contract.

The real root plus real Router test holds a citation response across blur, rejects its late media, blocks another selection while checking, then admits the selected view after a new root snapshot without replaying the old citation. Native playback records one paused position for the bound video and lifetime; reattachment restores it on canplay without calling play, clamps to refreshed duration, consumes it once and drops it for a different owner/video. This extends the previous disable/resume contract, which did not preserve position. Actual browser media and YouTube position retention remain unverified.

Focused checks pass 3 files / 52 cases; full coverage 174 files / 1,927 cases (lines 95.58%, branches 86%). Typecheck, full lint, full build, Node 40 and Worker 13 pass (existing HTTP/1 TODO 1; browser hydration disabled). Unchanged JS gates pass: library JA/EN 149,279/149,178 B, course list 149,261/148,766 B, dashboard 145,624/144,563 B. These are existing-route build accounting, not migrated detail/browser measurements. Main Server detail rendering, original complete viewer integration and final visual/physical-input/history/BFCache/performance acceptance remain incomplete. No browser control resumed. Evidence: verification-root-admission.json and javascript-root-admission.json.

Earlier shared-frame source `7b88570bbddcf63916bb2ed0a7573b2f56d655f6` passed [CI 46318246012](https://github.com/videoq-jp/videoq/actions/runs/46318246012) and CodeQL. Storybook passed 66 files / 866 stories. Actual checkout `018921e8f5b12c649a705f286f055e85e1677aad` and source both have tree `e040fe0c73ba4f2f9525dad998f665c76c13af0b`, verified using the checkout log and GitHub commit tree API against local source. This does not certify the later root-admission source. Receipt: ci-46318246012.json.


## Prepared viewer layout and original behavior

Source `76b9398aba49752f2d84433078e2b5c515d7c902` shares useCourseViewerLayout between the legacy detail view and the prepared Client viewer. It retains the assistant default, desktop/mobile tab order, temporary desktop fallback from mobile details, invisible mounted tab panels, player expansion and both scroll-container resets for citations. Tab keyboard navigation is shared through nextViewerTab. Visual viewport height and mobile composer focus retain their existing behavior. CoursePlayerPanelView shares the original black media geometry wrappers.

The new CourseViewer attaches refs, state, IDs and events to prepared root/player/panel/toggle/tab elements. ServerCourseViewerFrame and serverCourseViewerTabs reuse the original presentation factories, translated labels and icons on the Server. The Client controller imports neither icon factories nor translation dictionaries or presentation/style factories. It is not yet referenced by a production Server page, so current budgets do not measure its eventual detail-page closure or Flight payload. Main detail route and full original actions/chat/QA integration remain incomplete.

A one-off comparison extracted main `f6b9bb3e6db7248e1b36d252155c2f0907c7f90b` GroupPlayerPanel verbatim with its original ViewerPlayerFrame. Empty, native file, missing-file and YouTube states matched the new complete player DOM after normalizing only generated IDs and aria-controls. Temporary comparison modules/tests were removed. Permanent integration tests use the real Router/selection/viewer and prepared Server factories for collapse without media replacement, desktop/mobile panels and keyboard focus, composer focus, citation playback/scroll reset and visual viewport updates. A ReactDOM hydrateRoot test in JSDOM verifies a narrow viewport starts from the desktop Server snapshot, then switches responsive details with no recoverable error or replacement/lost position of native media. This is not real browser or Flight hydration acceptance.

Focused tests pass 4 files / 55 cases. Full coverage passes 175 files / 1,932 cases (lines 95.62%, branches 86.07%). Final typecheck and lint pass. Full build passed for the same production code before the final hydration test was added; that test is covered by final typecheck/lint/unit checks. Node 40 and Worker 13 pass with the existing cancellation TODO 1 and browser hydration disabled. Unchanged JS regression gates pass: library JA/EN 149,254/149,159 B, course list 149,244/148,745 B and dashboard 145,603/144,544 B. Three heavier routes still miss final targets. Actual browser appearance, media/physical input, history/BFCache and CPU/transfer remain outstanding. No browser control resumed. Evidence: verification-viewer-layout.json and javascript-viewer-layout.json.

Earlier root-admission source `35c2130d536c736f083819c69e738f90b0378cd4` passed [CI 46318912531](https://github.com/videoq-jp/videoq/actions/runs/46318912531) and CodeQL. Storybook 66 files / 866 stories pass. Checkout `43effc94a96aeca43c495ffc5e8221bc90f88aa0` and source share verified tree `5f4d833c0bded0d87ccc14ba605e625843cbc77f`. This does not certify later layout changes. Receipt: ci-46318912531.json.


## Server overview and interaction-only QA

Source `3f8a922ef47f03c8cd0770ecda0671fb0977a547` adds prepared learning details with the original overview/QA tab and panel structure. CourseLearningDetailsView is shared with the legacy wrapper; PreparedTabs now binds both viewer and learning tabs to the shared keyboard helper. Translated labels, icons, overview text, panel classes, loading indicator and module-failure alert/button presentation are prepared on the Server. The initial overview does not invoke the QA importer.

First QA activation loads the existing complete CourseQaPanel behind its existing auth/query/feedback providers, with only owner/course/locale and selected ID/title props. Its Client session must match the verified expected subject before mounting private QA; mismatches request a root check. Once loaded, the island stays mounted across tabs, video changes and transient root admission checks so drafts survive; active queries and citation callbacks are disabled during admission checks. The learning panels become inert while disabled. Owner/course/locale changes reset the private lifetime. Module loading has a 15-second deadline, and the prepared error UI retries a fresh lazy component. Late completion after unmount cannot mount the old island.

Focused tests pass 5 files / 76 cases, including real Router/selection/viewer integration, a controlled QA module and the existing QA component tests. Separate island tests verify the expected-user gate, inactive queries/citations, stable cache and locale subscription cleanup with provider/session/QA mocks. They are not real QA API/browser end-to-end evidence. A temporary main `f6b9bb3e6db7248e1b36d252155c2f0907c7f90b` comparison matched overview and tab/panel DOM in three description states after normalizing generated ID/ARIA reference values and attribute order. The first string comparison exposed attribute-order differences; canonical DOM attributes matched without changing production markup. Hidden original QA content was stubbed null to compare the deferred initial overview shell, not claim equality of initial hidden QA contents. Temporary fixtures were removed.

Full coverage passes 177 files / 1,944 cases (lines 95.66%, branches 86.12%). Final typecheck and lint pass. Full build passed for the same production code before a test-only type annotation was corrected; final static/full-unit checks cover that correction. Node 40 and Worker 13 pass, with existing HTTP/1 TODO 1 and browser hydration disabled. Unchanged regression budgets pass: library JA/EN 149,271/149,172 B, course list 149,259/148,759 B and dashboard 145,625/144,559 B. Three heavier routes still exceed final targets.

The main Server detail route still needs full viewer/actions/chat integration. These new factories/controllers are not yet referenced by a production Server page; existing-route budgets do not measure the eventual detail Client closure or Flight payload. The lazy QA still uses the existing interactive client dependencies after activation. Actual browser/Flight/QA operations, complete visual fidelity, physical input, history/BFCache and CPU/transfer remain outstanding. No browser control resumed. Evidence: verification-learning.json and javascript-learning.json.

Earlier viewer-layout source `8c3e98a612d9a4e9086c1de54f422e3839d5e775` passed [CI 46319638454](https://github.com/videoq-jp/videoq/actions/runs/46319638454) and CodeQL. Storybook 66 files / 866 stories pass. Checkout `9486fca0e18e7e4d6b2847ee9288f7cc91fa4ee1` and source share verified tree `607ecb28558d418e880efd1c12a1138fbe22198e`. This does not certify later learning changes. Receipt: ci-46319638454.json.


## Course video membership writes

Source `0eff32d2afc8b536a6cfdb5bc64a68cbe501cf09` adds useCourseVideoMembership and an interaction-only typed mutation adapter for existing memberships.removeVideo and memberships.reorderVideos APIs. The hook receives only owner/course/locale, IDs, admission/management guards and Client callbacks. The caller will supply the original confirmation and toast UI; that row/action/DND wiring is still incomplete. No new protected-write API or client-side authorization substitute was introduced.

One lock spans confirmation, removal and ordering. Removal does not import the transport until confirmation succeeds and rechecks ownership, admission, permission and membership after confirmation and module loading. It refreshes before conditionally clearing the removed selection; an integration test with the actual selection hook keeps a newer selected video intact. Ordering is optimistic, reconciles newer membership on rollback and refuses to send a stale membership set captured before module loading. Confirmed saves are not automatically retried after a later read failure, and saved order is retained in that failure state. Owner/course/locale changes abort requests and discard callbacks, including A-to-B-to-A with an old confirmation. Mobile guards block ordering while allowing confirmed removal. API authorization remains authoritative; abort does not promise a server write was undone.

The transport sends only the existing required ID payload with locale, cookies and cancellation/deadline signal. It does not import Query or dictionaries, never retries writes, rejects non-JSON diagnostics and notifies root once for HTTP or batched procedure authorization denial. The drag registry now accepts HTMLElement so the same detached engine can bind original div detail rows as well as li course rows. Actual sensor attach/detach tests retain both row and handle DOM/focus for both tags; physical dragging is not proved by those tests.

Focused checks pass 7 files / 63 cases; full coverage passes 179 files / 1,973 cases (lines 95.73%, branches 86.25%). Typecheck, full lint and full build pass. Node 40 and Worker 13 pass, with existing HTTP/1 cancellation TODO 1 and browser hydration disabled. Unchanged regression budgets pass: library JA/EN 149,272/149,175 B, course list 149,257/148,766 B and dashboard 145,625/144,563 B. Three heavier routes still exceed final targets. The new hook/adapter are not yet referenced by a production detail Server page; these numbers do not measure the final detail closure.

Original confirmation/toast/row controls, full detail Server rendering, actions/chat, actual API writes/browser/Flight, physical pointer/touch/keyboard drag, final visual/history/BFCache and CPU/transfer acceptance remain outstanding. No browser control resumed. Evidence: verification-membership.json and javascript-membership.json.

Earlier learning source `68a6eb3c90841d6ec60aaf7861a3ab00cabb4601` passed [CI 46320676516](https://github.com/videoq-jp/videoq/actions/runs/46320676516) and CodeQL. Storybook passed 66 files / 866 stories. Checkout `a1f4b6f2385bd01e3755f33758570dcaac38aabc` and source have verified tree `da4e337eadd386a0b2c74744d43f446849bc82b9`. This does not certify later membership changes. Receipt: ci-46320676516.json.

## Original feedback loaded on interaction

Source `337cffcb4fe20980b55620a035fe2a3cf97af87b` adds a lightweight owner/course/locale-scoped feedback bridge.
The existing FeedbackProvider, complete native confirmation dialog, notification
UI and i18n dependencies load only when confirmation or a toast is requested.
ServerCourseFeedback prepares translated loading, retry and cancellation controls
with the existing presentation components. The load has a 15-second deadline;
chunk failure allows an explicit retry or cancellation.

Confirmation requests wait for the original provider to register. Registration
occurs after passive-effect replay, so StrictMode cannot prematurely cancel the
first request. Losing root admission, disabling controls, changing owner/course/
locale, cancellation or unmount settles queued confirmations false and drops
queued notifications. An old owner A → B → A request cannot become active again.
The original provider handles active dialog closure and toast cleanup.

Focused checks use the actual feedback island and original dialog/provider:
3 files / 39 cases pass. Full coverage passes 180 files / 1,986 cases (lines
95.78%, branches 86.29%). Typecheck, full lint, full build, Node 40 and Worker 13
pass, with the existing HTTP/1 cancellation TODO 1 and browser hydration disabled.
Unchanged JS regression gates pass: library JA/EN 149,273/149,176 B, course list
149,260/148,766 B and dashboard 145,624/144,564 B. The new feedback boundary is
not yet connected to the main detail Server route, so these existing-route values
do not establish the final detail closure or performance. Original video rows,
membership/DND controls, remaining actions/chat and full browser acceptance still
need integration. Evidence: verification-feedback.json and javascript-feedback.json.

Prior membership head `994c227a` passed CI 46321720071 and Storybook 66 files /
866 cases. Actual checkout `2debdc1d2f07614b2eaeaaed1056bc57024919eb` and source
share tree `2bfd72d7db6add8ad2d05a99ab2d17d8e332c7fd`, verified locally and by
the GitHub commit API. This CI result excludes the later feedback source.

## Prepared video rows connected to original operations

Source `2fa2149ea9ac85be576f10c3e6542899d57918de` adds ServerCourseVideos and its small Client controller.
The Server prepares the original row/title/badge/drag/removal presentation, and
passes only IDs, messages and prepared elements to the Client. Full video records
remain in the Server factory. Selected and dragging class variants come from the
same presentation helper as the legacy row. The original list frame and empty
state now have shared pure views used by the legacy screen and Server factory.
Library-add triggers remain supplied slots; their dialog/action integration is
not completed by this change. The main detail Server route remains unconnected.

Rows use the actual selection/viewer contexts, owner-scoped membership hook and
deferred original confirmation/toast provider. Removal does not bubble selection
events; pending writes retain the original disabled/spinner behavior while
another row can still be selected. Confirmed writes revalidate the actual Router,
and removal cannot clear a newer selection. Errors retain media and use the
original error notification. Members retain selection without management controls;
mobile retains removal and hides drag handles, and a single desktop video retains
its original handle.

The detached DND engine registers these div rows. It loads on interaction and
keeps the row and handle DOM. Its input lifetime stops when videos are hidden,
admission is lost, management is disabled or writes are pending. Late modules
cannot revive that input. Restart now clears stale loading/error state in the
shared deferred loader. Tests exercise actual keyboard sensors and save complete
order, plus a held import across panel switches. Physical pointer/touch acceptance
remains outstanding.

Focused checks pass 5 files / 83 cases. A temporary original-main comparison
used immutable `f6b9bb3e` GroupVideoList and original row source: 6 states match
the current legacy output after normalizing generated IDs, including numeric
DND accessibility references. The initial difference was generated IDs only.
Reference modules and the temporary test were removed; product code was not
changed to satisfy the comparison. This proves shared legacy extraction fidelity,
not complete Server-route or browser fidelity. The new Trash2 SVG also matches
the original Lucide markup in a permanent test.

Full coverage passes 181 files / 1,998 cases (lines 95.78%, branches 86.26%).
Typecheck, full lint, full build, Node 40 and Worker 13 pass, with existing
HTTP/1 cancellation TODO 1 and browser hydration disabled. Final production source
was built; a later test-only refinement is covered by final static/unit checks.
Unchanged JS regression gates pass: library JA/EN 149,264/149,164 B, course list
149,251/148,754 B and dashboard 145,610/144,547 B. Three heavy routes still exceed
final targets. These are existing-route accounting values, not the eventual
detail closure or observed browser cost. Full Server detail/actions/chat and
final browser/media/history/BFCache/performance acceptance remain incomplete.
Evidence: verification-video-rows.json and javascript-video-rows.json.

Prior feedback head `77b134ad` passed CI 46323154002 and Storybook 66 files /
866 cases. Actual checkout `86b33f68106da233e9b3c1d9561fa2059478d13f` and source
share tree `e147fb9dfa9a167e0e5127022a161ef9b23775ed`, checked locally and through
the GitHub commit API. This result excludes later video-row changes.

## Original library picker connected on interaction

Source `b99f82a738265b509b7d7c2dbd1fd17f8c496ec4` supplies the original header and empty-state add buttons
in ServerCourseVideos. They activate an owner/course/locale-scoped lightweight
controller, request a root session check, and import the complete original
PickFromLibraryDialog only on activation. Opening the picker blocks underlying
removal/drag operations; pending membership saves disable its add triggers.
The initial boundary receives IDs, locale, flags and prepared elements, never
the full course or library. Its original interactive dependencies load later.

The lazy island uses a fresh owner-local query client and verifies the expected
account before enabling its protected course read. Course identity and management
role are checked before exposing the writable picker. Course outages produce the
prepared recoverable error, rather than an empty picker or diagnostic disclosure.
The existing full dialog supplies search, tags, ordering, multiple selection,
pagination, membership exclusion, addition and skipped-count feedback.

An optional enabled gate defaults true for legacy callers. During root admission
checks it closes the native dialog, disables input/submission and list/tag reads,
and retains the main search/selection state for the same owner. It closes nested
tag management without reopening that nested dialog above the restored picker.
The shared infinite-scroll hook now accepts an enabled gate; useVideos supplies
it, and suspended/unmounted observer callbacks cannot fetch another page later.
The normal legacy-open presentation is unchanged by the default gate.

Successful addition refreshes the actual Router and its prepared rows. If the
write completes during a root check, one read refresh waits for same-owner
admission. Owner/course/locale changes and unmount ignore obsolete callbacks and
dirty refreshes, including A → B → A. Closing retains the picker instance and
its search; trigger focus is restored after the original native dialog's close
effect. Import errors have explicit retry/cancel controls and a 15-second import
deadline. Existing submitted mutations are not claimed to be abortable or undone
when the UI is suspended.

Focused tests pass 5 files / 42 cases, including the actual original dialog,
its typed test HTTP transport, the prepared header trigger, protected course
lookup, selected IDs and subsequent prepared-row update. Controller tests cover
loading/error/identity/admission lifetimes, and observer tests cover late queued
callbacks. These are component/Router tests, not actual protected production API
writes or physical browser dialogs/focus/Flight verification.

Full coverage passes 183 files / 2,021 cases (lines 95.88%, branches 86.57%).
Typecheck, full lint, full build, Node 40 and Worker 13 pass, with existing
HTTP/1 cancellation TODO 1 and browser hydration disabled. Unchanged regression
budgets pass: library JA/EN 149,332/149,235 B, course list 149,313/148,815 B and
dashboard 145,621/144,561 B. The main detail Server route is still unconnected;
these values measure existing routes rather than the final detail closure.
Remaining header actions, complete chat/history and final detail/browser/media/
history/BFCache/performance acceptance remain incomplete. Three heavier routes
still miss final targets. Evidence: verification-library-picker.json and
javascript-library-picker.json.

Prior row head `e2b7f96c` passed CI 46324161276 and Storybook 66 files / 866
cases. Actual checkout `882deafd547feaf792d95473afbb2df2ed831419` and source share
tree `4de88163ce1fcf2349d0104e355d7c9a2f8be656`, verified locally and through
the GitHub commit API. This CI result excludes later picker changes.

## Original editing flow and shared operation lease

Source `158a1c025ba5addeecedbe2d096c8219913cd063` extracts the existing GroupEditDialog for both legacy and
deferred use. ServerCourseEditor prepares the original edit menu item and loading/
retry/cancel controls; current metadata and API/form dependencies load only after
activation. The island verifies the expected user, course identity and management
role. It uses the existing metadata mutation: only changed draft fields are sent,
unchanged values avoid a write, and original blank-name validation, errors, retry
and save/cancel behavior are retained. Same-owner admission checks disable the
form without losing the draft or its private cache.

The library and editor share one deferred dialog lifecycle. Owner/course/locale/
management-role changes abandon old callbacks. A synchronous course operation
lease prevents editor, library and row mutations from starting together. Nested
providers for the same owner/course/locale reuse the store; old releases cannot
unlock newer operations. Membership hooks release on completion/cancellation or
unmount, and dialog leases last until close or scope loss. Submitted mutations
are not claimed to be undone or abortable after API acceptance.

A failed background course refresh with cached permitted data now keeps an active
edit/add form and its pending-write restrictions, matching the legacy cached-data
behavior. Initial lookup failure remains a recoverable error. Admission errors
disable the form and request a root check. Regression tests await the actual
query-cache error state before checking pending forms; this avoids mistaking the
time before error delivery for retention. No automatic write retry was added.

Focused checks pass 8 files / 124 cases; final full coverage also exercises the
strengthened background-error assertions. A temporary original-main comparison
against `f6b9bb3e` matches edit-dialog markup in 5 states (closed, normal, empty,
Japanese/pending, and error), with generated IDs/ARIA references normalized.
Reference modules/tests were removed. The prepared Pencil SVG has a permanent
exact-markup comparison to Lucide. A component/actual-Router test opens the original
edit form from its prepared menu item, saves through typed test HTTP, updates the
prepared title and keeps media selection while serializing the other operations.
This is not full header disclosure or browser focus/menu acceptance.

Full coverage passes 185 files / 2,038 cases (lines 95.94%, branches 86.60%).
Typecheck, lint, full build, Node 40 and Worker 13 pass, with existing HTTP/1
cancellation TODO 1 and browser hydration disabled. Unchanged regression budgets
pass: library JA/EN 149,298/149,194 B, course list 149,285/148,786 B and dashboard
145,602/144,538 B. Main detail Server rendering is still unconnected, so these
existing-route values do not prove its final Client/Flight closure or browser
cost. Delete/leave/share/participants/dashboard, complete chat/history and final
visual/media/physical-input/history/BFCache/performance acceptance remain pending.
Evidence: verification-editor.json and javascript-editor.json.

Prior library head `aa8310e7` passed CI 46325322087 and Storybook 66 files /
866 cases. Actual checkout `d32228234e7fb05d5a5c4acbb55b8e8f6e375381` and source
share tree `d56dc9e349f19be4920db30d7cdf1d2edce97d49`, verified locally and with
the GitHub commit API. This CI result excludes later editor/operation changes.

## Prepared delete and leave actions

Source `a770568e98571a9e13eacacd6bad8615088ef1c0` connects the original owner-delete and member-leave
controls to the existing confirmation provider, shared course operation lease,
interaction-only typed transport and localized Router navigation. It retains the
original confirmation labels/leave description, inline error placement and busy
controls. ErrorMessage now delegates to the same pure ErrorMessageView; the banner
heading accepts prepared content without bringing its presentation factory into
the initial Client controller. Existing string/error behavior remains covered.

The transport uses existing protected courses.delete and courseMemberships.leave
procedures with only required IDs, credentials, locale and a cancellation/deadline
signal. It is imported after confirmation. Existing video membership transport
shares the same HTTP/JSON/admission handling; its prior contract tests still pass.
HTTP and procedure 401/403 trigger one root check, non-JSON diagnostics are not
shown, and mutation failure is never automatically retried. Chunk errors use
translated fallback copy. API message errors retain the original inline behavior.

The lease prevents concurrent edit/library/row operations. Confirmation and
import continuations recheck admission. Owner/course/locale/role changes abort
old requests, cancel an owned obsolete confirmation and ignore late callbacks.
Success during an admission check waits for same-owner return; A → B → A cannot
revive it. After a saved write, navigation failure offers read-only navigation
retry and never resends the mutation. Cancelled/failed writes release the lease;
saved writes retain it until navigation or scope teardown. Aborting a request is
not claimed to undo a write accepted by the API or a navigation already started.

Focused checks pass 6 files / 57 cases, covering actual confirmation, Router
navigation, prepared controls, shared-operation integration and typed test HTTP
transport. Full coverage passes 187 files / 2,064 cases (lines 96.00%, branches
86.64%). Typecheck, lint, full build, Node 40 and Worker 13 pass, with the existing
HTTP/1 cancellation TODO 1 and browser hydration disabled. The LogOut SVG has a
permanent exact comparison to its original Lucide output.

Unchanged regression budgets pass: library JA/EN 149,339/149,240 B, course list
149,325/148,829 B and dashboard 145,629/144,569 B. These measure existing routes;
the main detail Server route is still unconnected and its final closure remains
unverified. Header disclosure/share/participants/dashboard, complete chat/history,
actual protected writes and final browser/media/history/BFCache/performance remain
incomplete. Integration must also verify the transition where the successful exit
coincides with Server detail revalidation returning 404 after API commit; the
current component/Router tests do not exercise that Server lookup transition.
Evidence: verification-exit.json and javascript-exit.json.

Prior editor head `f0f6e7a4` passed CI 46326815974 and Storybook 66 files /
866 cases. Actual checkout `04fe17fafcc5a4c81b7dbe95ff878c655d6f813d` and source
share tree `3ef46b5e581ce16e83e47cdf241a1161baa9c76c`, verified locally and through
the GitHub commit API. This result excludes later delete/leave changes.

## Original sharing flow loaded on interaction

Source `10f6e46f99d17b72c9c0749592a43614dd7148b0` adds the prepared share menu item and an interaction-only
sharing island. Initial controls receive no course record, sharing slug or URL.
The island checks the expected account, course identity, management role and
locale before exposing the existing ShareLinkDialog/useShareLink implementation.
It retains generation, disable confirmation, current-link display, secure/fallback
clipboard support, copied-state timing and original notifications. Successful
updates refresh prepared Server data; read-refresh failure is reported separately
without resending a successful write.

The dialog controller now selects nested providers by action kind within the
same owner/course/locale/role scope. A share item nested under the editor opens
sharing, not editing, and the shared lease blocks edit/delete/library/row writes.
Sharing dependencies and private queries start on activation. The header's full
disclosure/focus wiring is still incomplete.

Optional enabled gates default true in the existing dialog/feedback provider.
Admission checks close and disable private controls and cancel a pending disable
confirmation without losing the main draft. The hook rechecks the active lifetime
after confirmation; old owner/course/language/unmount callbacks cannot refresh
the current view or display stale feedback. A same-owner copy finishing after
the dialog closes still retains its original copied feedback. Pending sharing
forms remain mounted on a background course refresh error when permitted cached
data exists; initial errors remain recoverable, sanitized failures.

Focused checks pass 7 files / 88 cases, including the original clipboard/fallback
hook tests and an actual-Router prepared-menu integration. New locale-copy tests
use the actual locale helper rather than the global identity-prefix mock. A
temporary comparison against immutable main `f6b9bb3e` matches sharing DOM for
disabled/enabled links, generation, deletion and copied feedback (5 states),
normalizing generated IDs/ARIA only. References/tests were removed afterward.
Share2 has a permanent exact SVG comparison against Lucide. These are component
and Router tests, not OS clipboard permissions or full browser/menu acceptance.

Full coverage passes 188 files / 2,081 cases (lines 96.07%, branches 86.75%).
Typecheck, lint, full build, Node 40 and Worker 13 pass, with existing HTTP/1
cancellation TODO 1 and browser hydration disabled. Unchanged regression budgets
pass: library JA/EN 149,313/149,218 B, course list 149,296/148,800 B and dashboard
145,614/144,552 B. Main detail Server rendering, participants/dashboard, full
chat/history and final detail/browser/physical-input/history/BFCache/performance
acceptance remain incomplete. These existing-route numbers do not prove the final
detail closure or Flight payload. Evidence: verification-sharing.json and
javascript-sharing.json.

Prior delete/leave head `88da1b9d` has successful Storybook (66 files / 866 cases)
in CI 46328011630. Its workflow was unfinished at capture; an earlier poll showed
coverage upload to Codecov active. This is not a full-CI success claim. The
completed job log was downloaded through the jobs/logs API. Actual checkout
`5baea4fe42f948621319a0da15d499213af53225` and source share tree `e791338f1fa68f292beaa190d8a3c870025f11d5`,
verified locally and through the GitHub commit API. This evidence excludes later
sharing changes.


### 参加者管理: admission 停止の準備

既存 CourseParticipantsDialog に既定 true の enabled を追加。false の間は取得・配送ポーリング・新規書込を止め、native dialog を閉じ、招待文面は保持する。確認待ちのメンバー削除は再開前に送信しない。courseId ごとにフォームの lifetime を分け、3→4→3 の旧確認と unmount 後の成功 callback を無効にする。既存レイアウトと通常時の操作は維持。

検証: CourseParticipantsDialog 28 cases pass（停止・再開の draft 保持、停止後の確認、3→4→3 の旧確認を追加）。web typecheck と変更ファイル ESLint pass。今回 full coverage/build/実ブラウザー比較は未実施。参加者用 lazy island・Server menu 接続は未完了であり、この準備だけでは初期 JS は減らない。コース詳細 main Server route も引き続き未接続。


### 参加者管理: 遅延読み込みと準備済みメニュー

Source `bc0b7cf1` は元の CourseParticipantsDialog を操作時だけ読み込む。準備済みの Users メニュー項目を共有／編集と同じ kind 別 Context に接続し、コース操作ロックを共用。既存のメール入力・宛先プレビュー・招待結果・再送・取消・削除確認・配送追跡をそのまま使用する。期待ユーザー、権限、コースID、言語の準備後に private form を表示。成功後は Router を再取得し、再取得失敗だけを通知して書込を再送しない。閉じると元のトリガーへフォーカスを戻す。

全体189ファイル／2,094件、行96.08%、分岐86.76%。型・Lint・全体ビルド・Node 40件／Worker 13件が通過（既存HTTP/1切断TODO 1件、browser hydration false）。JS回帰予算は変更せず通過。今回の参加者用メニュー統合テストは実Router・元のフォーム・テストHTTPを使うが、実ブラウザーや実APIへの書込を証明しない。詳細メインServer画面、ダッシュボード、全管理メニュー、チャット／履歴は未完了。詳細画面の最終JS、Flight、転送／CPU、全画面忠実性、履歴／BFCacheも未検証。

証跡: `verification-participants.json`, `javascript-participants.json`。


### コースダッシュボード: 遅延読み込み

Source `881cfefb` は元の DashboardDialog、AnalyticsDashboard、時系列・フィードバックの Recharts 表示を操作時だけ読み込む。元の管理メニューと同じラベル・SVGの準備済み項目を kind 別 Context に接続。期待ユーザー、owner権限、コースID、言語の確認後に既存 chat.analytics を取得する。認証確認中は取得と native dialog を止め、同じユーザーの確認後は5分の既存キャッシュを再利用。enabled の既定値は true で、既存経路の表示・通常操作は変更しない。

関連3ファイル／26件、全体190ファイル／2,103件、行96.15%、分岐86.87%。型・Lint・全体ビルド・Node 40件／Worker 13件が通過（既存HTTP/1切断TODO 1件、browser hydration false）。準備済み項目から元のダッシュボードが開き、操作ロックを共用し、閉じると項目へフォーカスが戻る。メディアDOMは保持され、読み取りのみの操作でコース再取得は起きない。JS回帰予算は変更せず通過。動画一覧JA/EN149,310/149,214 B、コース一覧149,299/148,803 B。

実ブラウザーでのグラフ／tooltip操作、全画面比較、詳細の最終JS／Flight／CPU／転送は未検証。メイン詳細Server画面、管理メニューの disclosure と可視トリガーへのフォーカス復帰、チャット／履歴の統合は引き続き未完了。共有コース・動画詳細・adminの最終目標も未達。先行の参加者head 5edd69e0 のCI 46342823197は観測時 in_progressであり、今回のダッシュボードのCI成功証跡ではない。

証跡: `verification-detail-dashboard.json`, `javascript-detail-dashboard.json`。


### 管理メニュー: 元の disclosure と可視トリガーへの復帰

Source `bb15e8b5` は ViewerActionsMenu の開閉処理を共有Controllerへ抽出し、従来のButton/Lucide依存は既存wrapperに残す。ServerCourseActions は元の共有・参加者・ダッシュボード・編集・削除の順番、Button／MenuList／SVGを準備し、memberには退出ボタンのみを表示。Contextから可視管理ボタンを各deferred dialogへ渡し、非表示メニュー項目へ戻る問題を防ぐ。削除確認のキャンセル・失敗も、同一scopeがactive/admittedでトリガーが接続中の場合だけ戻す。

実Routerと元の4ダイアログを用いたメニュー開閉／復帰、削除確認キャンセル、member表示を追加。関連3ファイル／43件、全体190ファイル／2,109件、行96.16%、分岐86.89%。型・Lint・全体ビルド・Node 40件／Worker 13件通過（既存HTTP/1切断TODO 1件、browser hydration false）。既存のArrowDown・Escape・外側pointer・Tab操作テストも通過。

immutable main `f6b9bb3e` のViewerActionsMenuと、closed/open/Escape後/outside pointer後の4状態のDOM一致を確認。正規化は生成ID／ARIA参照と属性順のみ。参照fixtureと比較testは確認後削除。メニュー開閉処理の表示比較であり、ヘッダー／画面全体や実ブラウザー操作を証明しない。

JS回帰予算は変更せず通過。動画一覧JA/EN149,347/149,247 B、コース一覧149,542/149,043 B。メイン詳細Server経路、masthead全体とチャット／履歴の統合、詳細の最終JS／Flight／CPU／転送、全画面比較・履歴／BFCacheは未完了。証跡: `verification-management.json`, `javascript-management.json`。


### ヘッダーとコース管理scopeの組立

Source `af30751a` は元の ViewerHeaderView／BrandLogo と準備済み管理メニューを ServerCourseHeader に組み合わせる。コース名のh1とtitle、元のロゴ・余白・表示クラスを共用。日英の一覧リンクは既存ApplicationLinkに明示的なlocalizedPathを渡し、実Routerで /videos/courses と /en/videos/courses へ移動する。ServerCourseManagement は確認・退出／削除・共有・参加者・集計・編集を同一コースscopeで配置するServer側の組立部品で、既存テストの手書きのprovider階層を置き換えた。

関連1ファイル／25件、全体190ファイル／2,111件、行96.16%、分岐86.89%。型・Lint・全体ビルド・Node 40件／Worker 13件が通過（既存HTTP/1切断TODO 1件、browser hydration false）。全メニュー／元ダイアログのフォーカス復帰、member退出、動画DOM保持と、日英の実Routerリンク遷移を含む。JS回帰予算は変更せず通過。動画一覧JA/EN149,347/149,250 B、コース一覧149,540/149,046 B。

今回ヘッダーのimmutable-main DOM比較や実ブラウザー全画面比較は未実施。メイン詳細Server経路、チャット／履歴、最終JS／Flight／転送／CPU／履歴・BFCacheの検証は未完了。元の画面は初期タブがassistantのため、後続のチャット移行では入力欄の初期表示を保つ必要がある。証跡: `verification-header.json`, `javascript-header.json`。


### チャット入力欄の表示分離

ChatComposer の表示を ChatComposerView に分離し、翻訳済み placeholder/sendLabel を受け取る。既存ChatComposerは翻訳を渡すwrapperとして維持し、入力・キー・送信・focus callback、disabled／loading、Input／Button／Send SVGは同じものを使用する。後続の初期HTMLに元の入力欄を準備するための変更であり、チャットの遅延読み込み自体はまだ未接続。

ChatPanel 38ケース、web型検査、変更ファイルESLintが通過。変更前HEADのChatComposerとempty／draft／loading／disabledの4状態がDOM一致（属性順のみ正規化、参照fixtureと一時testは削除）。この段階では全体coverage/build/実ブラウザーは再実施していない。ヘッダーの全体検証2,111件とは別の検証範囲。


### チャット枠の表示分離と全体再検証

Source `3b43755f` は ChatPanelFrameView へ元の枠・見出し・履歴タブ表示を分離。既存wrapperが権限判定と翻訳を行い、元と同じ表示・tab callbackを渡す。変更前head `2a8ae58a` と、ownerのchat/history、履歴なし、共有見出しの4状態でDOM一致（属性順だけ正規化）。タブclickも元と同じhistory callbackへ届く。参照fixtureと一時比較testは削除済み。

ChatPanel 38件、web型検査、変更ファイルLint、全体ビルドが通過。全体190ファイル／2,111件、行96.17%、分岐86.86%。Node 40件／Worker 13件（既存HTTP/1切断TODO 1件、browser hydration false）、JS回帰予算も変更せず通過。先行の入力欄分離2a8ae58aも含めた全体検証。

これは元の初期UIをServerで準備するための抽出であり、この変更だけではチャット初期JSは削減されない。チャット全体の遅延読み込み、認証確認中の送信／履歴／CSV／stream停止と下書き保持、main詳細Server経路、全画面browser・performance・履歴／BFCacheの受入は未完了。証跡: `verification-chat-presentation.json`, `javascript-chat-presentation.json`。


### 履歴／CSVのadmission停止準備

useChatHistory に既定trueの admitted を追加。falseの間は新規履歴取得とCSV出力を開始しない。コース／共有経路／admissionが変わると出力要求のscopeを失効させ、キュー済みの古い要求が新しいコースへ向け直されることを防ぐ。unmount後のcallbackも出力しない。既存enabledは履歴タブの取得条件として維持し、旧呼び出しのCSV出力条件は変えない。

関連2ファイル／12件、web型検査、変更ファイルLint通過。停止中の取得／CSV抑止、再開、既存キャッシュ保持、旧既定動作、unmount後、共有経路拒否、キュー後コース変更を検証。今回full coverage/buildは未実施。ChatPanelからのadmitted接続は未完了であり、既に開始済みのCSVダウンロード／HTTP取得を中断するものではない。送信・stream・会話復元・UI停止を合わせた後続の統合と実ブラウザー検証が必要。


### 開始済みCSVの中断

exportChatHistoryCsv に任意AbortSignalを追加し、fetchへ渡す。開始前・response後・blob取得後で中断を検査し、遅れて完了した本文からダウンロードを作らない。useChatHistory はコース／共有経路／admission変更とunmountで開始済みCSV controllerを中断する。意図した中断は失敗ログにしない。従来のsignalなし呼び出しとダウンロード後のobject URL／リンク破棄は維持する。

関連3ファイル／56件、web型検査、変更ファイルESLint通過。pause／course変更／unmount時の実signal中断と、blob待機中に中断したAPIがobject URLを作らないことを検証。今回全体coverage/build／実ブラウザーは未実施。ChatPanelからのadmitted接続と、履歴読込・送信stream・会話復元・UIの統合停止は依然未完了。新規optional引数だけでは既存画面で自動停止しない。


### 会話復元のadmission停止準備

useChatConversations に既定trueのadmittedを追加。falseの間は自動一覧／詳細取得と生成中ポーリング、新規会話・選択・記憶・削除開始を止める。コース／共有経路／storageKey／admission変更で古い確認scopeを失効させ、同じユーザーの選択stateは保持する。既存のChatPanelから渡す接続は未完了。手動refetch/fetchNextPageと開始済み通信の中断も後続対応であり、完全な通信停止とは扱わない。

関連4ファイル／55件、全体192ファイル／2,122件、行96.21%、分岐86.86%。web型検査と変更ファイルLint通過。全体検証で前回CSV AbortSignal追加に対するChatPanel／ChatHistoryの古い期待値2箇所も修正した。今回build／実ブラウザーは未実施。チャットの初期表示・全stream／履歴・CSV／会話復元を接続し、main詳細Server画面の最終JS・Flight・CPU・転送と忠実性を確認する作業は残る。


### 会話取得の手動操作停止

useChatConversations が返すlist/detailのrefetch・fetchNextPage・fetchPreviousPageをadmissionとcourse／share／storage scopeで検査する。停止中は現在のquery snapshotを返し、通信やcache errorを追加しない。自動取得のenabledだけを無視する手動refetchからprivate通信が始まる余地を塞ぐ。停止前のretry callbackにも最新の停止状態を適用する。

関連2ファイル／41件、web型検査、変更ファイルLint通過。停止中の全6操作でHTTP handlerが呼ばれず、再開後はrefetchが動くことを検証。今回full coverage/build／実ブラウザーは未実施。開始済み取得の中断とChatPanelの統合接続は未完了で、最終的なチャット停止・遅延読み込みの完了とは扱わない。


### 会話取得のキャンセル

認証確認でadmitted=falseになった際とhook破棄時に、同じstorageKeyの会話一覧／詳細queryをcancelQueriesで中断する。既存queryFnはtRPCへQueryのAbortSignalを渡すため、中断がtransportへ伝わる構成。フィルターは会話pathとstorageKeyの両方で絞り、他scopeのcacheは削除しない。

関連2ファイル／43件、web型検査、変更ファイルLint通過（最後の追加テストはunit実行確認）。停止前に始まった取得の遅い結果がcacheに入らず、再開後は同じ会話IDで再取得すること、背景retryを止めても既存のcacheオブジェクトと選択が維持されることを検証。テストHTTP handlerの完了を遅らせたQueryキャンセルの証拠であり、実ブラウザーの通信／APIサーバー処理中断の証拠とは区別する。ChatPanelからのadmission接続、stream停止、初期UI／遅延chatの接続、main詳細Server経路は未完了。今回full coverage/build／browserは未実施。


### chat streamのadmission停止準備

useChatMessages に既定trueのadmittedを追加。停止中は送信とfeedbackの新規開始を抑止し、開始済みstreamのAbortControllerと描画controllerをabort、loadingと送信ロックを解放する。inputと受信済みmessagesは破棄しない。遅い旧stream eventは既存sendChatAnswerのcancelled検査で採用されない。旧requestのfinallyは新しいrequestのロックを解除しない。

useChatMessages 33件、web型検査、変更ファイルLint通過。停止中のdraft保持／再開送信と、stream開始後のsignal中断・遅いevent破棄・messages保持を追加。今回full coverage/build／browserは未実施。ChatPanelへのadmitted伝播とUI停止、pause後のサーバー上の生成状態を含む会話復元、開始済みfeedback結果のscope処理、初期表示／遅延chatとmain詳細Server経路の統合は未完了。クライアントsignal中断はサーバー生成そのものの停止を証明しない。


### ChatPanelへのadmission伝播

ChatPanelに既定trueのadmittedを追加し、会話復元・履歴／CSV・送信streamへ伝播する。停止時は元のframeにinertを付け、履歴tabとcomposer・追加取得・提案質問を無効化し、引用遷移も抑止する。wrapperや別の簡易チャットへ置き換えず、同じActiveChat／input／会話stateを保持する。既定時はinert属性を出さず、旧画面の通常操作を保つ。

関連5ファイル／91件、web型検査、変更ファイルLint、全体build通過。統合testで未送信draftとinput DOMの保持、停止時の入力／history tab無効化・inert・Enter送信抑止、再開送信を検証。今回full coverage／実ブラウザーは未実施。上位RSC admissionからChatPanelへ渡すdeferred island接続は未完了。開始済みfeedback結果のscope処理、停止後のサーバー生成／復元整合、main詳細Server経路と最終JS／Flight／性能／全画面比較は引き続き残る。


### 完全なChatPanelを包むdeferred island

CourseChatIsland／15秒timeout付きloader／contractを追加。元のChatPanelをowner-local QueryClient、言語準備、期待ユーザー、protected courses.getのコースID／access_role確認後に表示し、admittedと引用再生／composer focusを渡す。ownerにだけ履歴を表示し、memberは元のチャットのみ。subject／course／locale変更ではisland全体をkeyで破棄し、古いdraft/cacheを引き継がない。同一scopeの認証確認では元のChatPanelを保持して停止する。

新規5件、web型検査、変更ファイルLint通過。元のcomposerのdraft／DOM保持、admission再開、期待identity／pause時の取得抑止、member履歴非表示、course不一致拒否、scope変更時のdraft破棄を検証。今回full coverage/build／実ブラウザーは未実施。loaderはまだ親controller／main詳細Server経路から呼ばれず、初期HTMLの元composerと完全ChatPanelの引継ぎも未接続。この追加だけで初期JS削減を主張しない。開始済みfeedbackのscopeとサーバー生成／復元整合、最終Flight／性能／全画面／履歴・BFCacheは未完了。


### 遅いfeedback応答のscope

useChatMessagesのfeedback callbackをcourse／share／conversation lifetimeで検査する。移動／unmount後のapply・cache refresh・pending表示・error logを抑止。同一scopeのpause中は保存済みfeedbackのlocal表示を保持し、cache更新を回答ID別queueに置いてadmission再開後に実行する。scope破棄でqueueを捨て、成功したwriteを再送しない。

関連2ファイル／41件、web型検査、変更ファイルLint通過。新規testでwrite開始後のconversation変更と遅い応答を組み合わせ、古いfeedbackが表示へ反映されないことを確認。pause中のqueue更新／再開と実ブラウザーの受入は後続の統合検証が必要。今回full coverage/build未実施。deferred chatの親controller／初期HTML引継ぎ／main詳細Server経路は未完了。


### 初期入力欄から完全chatへのdraft引継ぎ準備

CourseChatIsland→ChatPanel→useChatMessagesへoptional initialInputを追加し、初回mountのinput stateだけに採用する。再レンダーやadmission再開で入力を上書きしない。最初の会話IDに限定し、後から別の会話を開いた時に初期draftを再利用しない。既存呼び出しの既定inputは空のまま。

関連3ファイル／79件、web型検査、変更ファイルLint通過。新規island testでprepared draft採用後の継続入力、古いsnapshotによる上書き抑止、pauseでの保持を確認。初期会話限定の最終調整後も79件と対象Lint通過。今回full coverage/build／browser未実施。初期composerの軽量controllerからこの値を渡す接続、focus／selection引継ぎ、main詳細Server経路は未完了。


### 初期composer用の軽量起動controller

CourseChat／CourseChatInput／Retryを追加。Server準備済みinputへdraft／イベント／admissionだけをbindし、focus／入力で初めてCourseChatIslandをlazy importする。読み込み中のfallbackも同じcontextから最新draftを表示し、本体mountへinitialInputを渡す。module失敗時は初期入力欄とprepared retryを表示し、retryでlazy generationを作り直す。subject／course／locale／roleをkeyとしてscope変更時に初期化する。

新規2件、web型検査、変更ファイルLint通過。未操作時importなし、focus後だけimport、待機中typingの本体への引継ぎ、admission停止時起動抑止、失敗／再試行時のdraft保持を確認。テストのislandはstubであり、完全ChatPanelとのhandoff受入ではない。送信／Enter・履歴tabの初期操作引継ぎ、focus／selection復元、元の初期画面Server factory、main詳細経路は未接続。この部分だけを移行完了と扱わない。今回full coverage/build／browser未実施。


### composer focus／selection引継ぎ

ChatComposerViewの元Inputへoptional refを渡し、ChatPanel／CourseChatIslandから初期composer controllerへ接続する。controllerは入力欄破棄時の選択開始／終了／方向を記憶し、同一admissionで入力中だった場合だけ新しいInputへfocusと選択を復元する。別のfocus先へblurした場合とadmission停止時は引継ぎ権を捨て、ユーザーの移動先を奪わない。wrapper DOMは増やさない。

既存island／ChatPanelを含む関連3ファイル47件と、追加後controller4件が通過。web型検査・変更ファイルLint通過。追加2ケースは本体Inputをref対応stubにして、入力のfocus／backward選択範囲復元と、読み込み中に外側ボタンへ移動した場合のfocus維持を検証。実ChatPanelへのref伝播は型・既存テストの範囲であり、実ブラウザーhandoff受入は未完了。送信／Enter／履歴操作の引継ぎ、元の初期Server表示とmain詳細経路の接続は残る。今回full coverage/build未実施。


### prepared composerの送信引継ぎ

CourseChatInputのEnterとCourseChatSendのclickで、questionとUUIDを持つ送信要求を保持する。空白／停止中／二重要求を無視し、IME composing EnterとShift+Enterでは送信しない。要求待機中は入力と送信buttonを無効化。CourseChatIslandから元ChatPanelへ要求を渡し、会話が利用可能かつadmitted／remoteBusy=falseの時だけ一度採用する。採用callbackで親の要求を消し、成功済み要求をretry generationへ持ち越さない。StrictModeのeffect再実行で送信がabort後に失われないようmicrotaskで採用し、cleanup済みeffectは実行しない。

関連3ファイル／51件、web型検査、変更ファイルLint通過。controllerのロード待ちEnter／composing／重複clickと、実ChatPanelのStrictMode＋同ID再レンダーでHTTP stream1回・採用1回を検証。controllerの本体はこのtestではstub、実ChatPanelのtestは別のため、完全なdeferred handoffの統合受入は未完了。元の初期Server表示、履歴tab初期操作、main詳細Server経路、実ブラウザー／最終JS／Flight／性能／BFCacheは依然未完了。今回full coverage/build未実施。


### 元の初期chat UIと完全chatの統合

Source `7dfbc6d4` は元のassistant bubble・MessageBody書式・composer構造を共用し、ServerCourseChatが初期frame／挨拶／input／send／owner履歴tabを準備する。初期履歴操作は元ChatPanelのinitialTabへ、Enter送信は既存streamへ接続。island stubを用いないtestで、初期DOMと元ChatPanelの一致（test翻訳label、属性順のみ正規化）、履歴click後の既存protected history取得、prepared Enter後の元stream1回とquestion／course ID／入力clearを確認。

全体194ファイル／2,144件、行96.24%、分岐86.75%。型・全体Lint・全体build、Node40件／Worker13件が通過（既存HTTP/1切断TODO1件、browser hydration false）。JS回帰予算は変更せず通過。動画一覧JA/EN149,354/149,257 B、コース一覧149,544/149,049 B。

全体testで前段のfeedback scope対応が既存のunmount後cache更新契約を壊していたため修正した。古いUIには反映しないが、成功保存は元コースcacheへpatchし、aggregateをprivate refetchなしで失効させる。元の契約testも通過。既存の別コースcacheには触れない。

main詳細Server経路は未接続。保存済み会話がある場合の初回自動復元、immutable-main日英の全画面browser比較、focus／selection／IME／物理入力、履歴／BFCache、詳細の最終JS／Flight／転送／CPUは未完了。このstandalone factoryだけでは詳細全体のJS削減を証明しない。証跡: `verification-prepared-chat.json`, `javascript-prepared-chat.json`。


### 保存済み会話の初回復元

private/shared既存storage key計算をconversationStorageKeyへ共用化し、旧キー形式を維持。CourseChatはuseSyncExternalStoreで同一subject／courseのlocalStorage metadataを確認し、既存restoreConversationSelectionで有効なrestore指定がある時だけ操作前から完全chatを読み込む。Server snapshotはnullで、ブラウザーstorageにはServerから触れない。取得済みmetadataからstateを一度requestedに進め、会話内で新規会話へ移っても初期表示へ戻らない。壊れたstorage・別ユーザーのkeyでは起動しない。

関連3ファイル／56件、web型検査、変更ファイルLint通過（最終useSyncExternalStore調整後は関連testと対象Lint）。実ServerCourseChat→CourseChatIsland→ChatPanel経由で、操作なしに保存UUIDの既存protected会話取得へ進むことと、別ユーザーkeyが読込を起動しないことを検証。今回full coverage/build／browserは未実施。初回HTMLからの実hydration・保存済み会話のロード中表示比較と、main詳細Server経路・全画面／最終JS／性能・履歴／BFCache受入は未完了。


### 詳細画面全体のServer側組立

ServerCourseDetailViewに、元のh-dvh root／7:3 desktop grid／player／learning details／mobile details tab／video list／assistant panelをまとめる。準備済みheaderと全管理provider、動画選択・操作、QA、deferred chatを同一コースscopeへ配置。CourseChatViewer bridgeが引用を既存selection.playFromTime＋revealPlayerへ、入力focusを既存mobile折りたたみへつなぐ。Serverから関数propsを渡さずClient Contextで接続する。ServerCourseDetailViewのcourseレコードはServer組立内に留まり、Client controllerへは既存ID／prepared nodeのみを渡す。

新規3件、web型検査、全体Lint通過。実Router下でdesktopのheader／placeholder／overview／元の全管理項目順、mobile detailsへの切替とplayer DOM保持、memberの退出とowner history非表示を確認。empty course fixtureでの組立testであり、全状態のimmutable-main DOM比較や実Flight／browserの受入ではない。main詳細Server経路への登録とデータ取得の接続は次段階で、現時点では未接続。unavailable／error／削除後404遷移と、全画面／最終JS／Flight／性能／履歴・BFCacheの検証は残る。今回build／full coverage未実施。


### 日英main詳細Server経路の接続（JS予算未達）

Source `f9f51645` で /videos/courses/:id と /en/videos/courses/:id を登録。request-local courseDetailData／loader／prepared mediaと全体Server viewを接続し、LegacyAppへfallbackしない。rootのSessionBoundaryを継続利用し、application-routeは詳細で共通shellを追加しない。503の取得失敗は元の中央配置ErrorMessageと一覧導線を使用。403／404等の境界はdiagnosticsを出さない。

全体195ファイル／2,149件、行96.05%、分岐86.68%。型・全体Lint・全体build、Node41件／Worker13件が通過（既存HTTP/1切断TODO1件、browser hydration false）。新規built Node testは日英のHTML、private no-store、session／courses.get各1回、account／chatのeager取得なし、identity／transcript／share record非漏出、匿名redirect、403と503を確認する。

経路追加で一覧等の初期JSが150kを超えたため、詳細Client参照の入口を共用し、client buildの投機的modulePreload表を無効化。native dynamic importの静的依存は操作時に通常どおり取得される。初回操作時latencyへの影響はbrowserで要計測。既存の回帰上限・最終上限は一切緩めず通過し、動画一覧JA/EN148,155/148,057 B、コース一覧148,727/148,227 B。Server側tab／player／greeting iconを既存と同じSVG nodesへ置換し、Lucide Client依存を除外。

新しい詳細のJA/EN予算計測を追加し、詳細カテゴリと同じ180,000 Bをgateにした。現在193,969/192,060 Bで**失敗、budget command exit1**。重いchat/query/chart/i18n/Lucide等の禁止初期依存は0件だが、制御とprepared Flight量の削減が必要。Flight149,571/149,471 Bはdiagnostic encodingで、HTMLに埋め込まれるため追加wire transferとして加算しない。この接続を移行完了／性能受入と扱わない。

全画面日英browser・実hydration・物理入力・履歴／BFCache・owner／late APIとFlight・保存済み会話・削除成功とdetail再取得404が重なる遷移の受入は未完了。共有コース・動画詳細・adminも最終目標未達。証跡: `verification-main-route.json`, `javascript-main-route.json`。


### 重複prepared表示の削減で詳細180k gate通過

Source `287652d7` はダイアログの同じloading／failure／cancel／retry表示をimmutable ReactNodeとして共有する。library／edit／share／participants／dashboardの制御・DOMは変えず、nearest CourseDialog Contextで元の操作を選ぶ。serverTranslationsがrequestごとに作る翻訳関数をWeakMap keyとし、cacheには翻訳済み表示だけを置く（subject／course／sessionを持たない）。共通loading nodeと装飾spinnerも再利用し、Flightが同じnodeを参照できるようにする。

日英detailの初期JS計測が193,969/192,060 Bから178,840/177,902 Bへ減り、180,000 B gateを両方通過。budget command exit0、既存上限・禁止依存条件は変更なし。Flight診断値は149,571/149,471 Bから107,780/108,076 B。これはHTML内encodingの値で、追加wire transferへ加算しない。UIや操作の削減、予算の緩和、依存計測の除外は行っていない。

関連4ファイル46件、全体195ファイル／2,149件、行96.06%、分岐86.68%。型・全体Lint・全体build、Node41件／Worker13件通過（既存HTTP/1切断TODO1件、browser hydration false）。実ブラウザーの全画面比較／hydration／物理入力／履歴・BFCache／owner・late Flight／削除成功と404再取得が重なる遷移／実転送・CPU・初回操作latencyは未完了。共有コース・動画詳細・adminの最終JS目標も未達。証跡: `verification-flight-dedup.json`, `javascript-flight-dedup.json`。


### 初回main実ブラウザー確認: 操作受入未完了

Head `2d555e2e` をEgo Browser TaskSpace395とlocal synthetic API/mediaで起動し、元main f6b9bb3eの既存比較用SPA distと照合。両方でPCの元のheader／native video／overview／tabs／assistant greeting／composer構成を確認し、Server側で元の5項目管理メニューが開いた。スクリーンショットを実際に閲覧済み。ただしRSC1841×940、original1829×928とviewportが異なり、pixel／geometry一致の証明ではない。DeviceMetricsOverrideの1440×1000は保持されなかった。

入力fillはdisabled状態との競合でtimeout、管理clickも認証確認status overlayに遮られた。観測ではvisibilitychangeとinput blur/focusが反復し、.rsc resource111件が記録された。Ego側の可視状態操作とアプリの再取得のどちらに原因があるかは未確定。Emulation.setFocusEmulationEnabledで一度menu操作できたが、入力中の反復は解消していない。成功扱いせず、次にvisibility／admission／revalidationの関係を切り分ける。アプリのguardを無効化して操作受入を通すことはしていない。

実draft／send／dialog／日英mobile／履歴・BFCache／CPU・実転送の受入は未完了。元SPAは先行の互換build／一時aliasを使い、immutable-lockfile性能baselineではない。TaskSpace395はkeep[]で終了しfixture process55506もexit0。証跡: `browser-first-main/`。
