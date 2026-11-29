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
