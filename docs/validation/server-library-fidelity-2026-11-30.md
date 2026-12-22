> Historical evidence: this report describes the retired server-component experiment at the revisions recorded below. It is not a current setup, test, deployment or acceptance procedure. See [the SPA architecture](../architecture/browser-javascript.md) and [the removal report](rsc-removal-2026-12-05.md).

# Server library and dashboard: preserve the existing interface

Status: draft implementation, not acceptance of #1820 or the overall migration. Final browser verification remains outstanding.

## Resulting implementation

The legacy application and Server routes share the existing page header, masthead/footer structure, guide steps, dashboard sections, library toolbar, card row, badges and Button styles. Search, sort, status/tag buttons, tag management and infinite scrolling retain their existing positions and presentation. The Google Fonts links omitted from the initial RSC document have been restored to match `index.html`.

Data, translations and UI/style factories remain on the server. Small client controllers attach menu, navigation, filter, dialog, thumbnail and dismissal behavior to prepared Server elements. They do not import the presentation components or Tailwind class-merging implementation. The Radix sorting control and original upload/tag dialogs load on interaction. Opening a dialog through either a trigger or a direct upload URL requests a root session check before exposing its independent auth/query island.

Infinite scrolling requests 24 server-rendered rows from `/videos/_page` or `/en/videos/_page`, outside the application layout. The resource response cannot patch the visible application/list route. A response must match the requesting document's owner, filter and base snapshot before insertion. Another owner's response triggers root session checking and is not appended. A list error keeps existing rows and offers explicit retry.

`ServerVideoRows` reuses the identities of identical status badges, tags and placeholders within one render. Flight can reference their existing representation rather than serializing each subtree again. The maps are local to that render and never share user data or locale between requests. The legacy and Server card still use the same `VideoCardView`.

## Loaded-page revalidation follow-up

The view identity now includes owner, locale/action, canonical filters and initial page, rather than the changing root request ID. Same-view focus/session revalidation retains owned rows while active fetchers refresh them. A stable view token lets React Router perform one refresh per loaded page without a second manual query round. Equivalent query spelling and trailing slashes still refresh retained pages; leaving the canonical view abandons its page requests.

The real-router tests cover multiple retained pages, a held refresh, late superseded responses, owner/filter changes, equivalent URLs, partial failures with explicit retry and deletion that shortens the list. A fresh first page with no next page clears appended rows. The tests use the actual resource revalidation policy, but simulated loader responses; final browser acceptance is still required. Expired resource sessions preserve user filters in the login return URL and strip internal append parameters.

Canonical query comparison imports only the pure `@videoq/trpc/resource-id` helper, preserving the old schema export for API consumers. Status-side and ordered tag-group element identities are reused only within a server render, retaining the same existing card markup while reducing repeated Flight serialization.

## Build accounting and payload evidence

The library budget now uses a synthetic 50-video catalog, its full first page of 24 cards, and two tags. The capture fails unless the actual HTML contains 24 cards and their 24 status badges. It does not use a one-row fixture to pass the target.

The unchanged budget sums individual gzip level-9 JS files and executable inline script bodies. It includes captured Flight client references, ancestor patches and automatic route discovery; later interaction imports are excluded. This is conservative build accounting, **not** observed production transfer or execution. Inline Flight encodings are part of the HTML and must not be added again as wire transfer.

| Route | Gzip accounting | Limit |
| --- | ---: | ---: |
| Dashboard JA | 145,045 B | 150,000 B |
| Dashboard EN | 143,982 B | 150,000 B |
| Library JA, 24 rows + tags | 149,893 B | 150,000 B |
| Library EN, 24 rows + tags | 149,789 B | 150,000 B |

The initial closure contains the router/React runtime and small controllers. It excludes tRPC, Query, i18n dictionaries, charts, conversion/upload SDKs, Radix Select, presentation factories and Tailwind merge. The raw payload must still be considered: the full-page fixture is materially larger than the original one-row sample, and the remaining gzip headroom is small.

For the same 24-row Japanese fixture, sharing presentation element identities changed raw HTML from 214,049 B to 178,977 B, raw initial Flight from 114,509 B to 83,571 B and executable inline bodies from 128,191 B to 93,615 B. Gzip accounting fell from 163,347 B to approximately 149,555 B. The method and 150,000 B cap were not relaxed. These are synthetic render measurements, not browser CPU or production wire measurements.

The before/after budget reports are saved under `artifacts/server-library-fidelity-2026-11-30/`. Other unmigrated routes, including shared course, video detail and admin, still exceed their final targets.

## Verification

- The final full frontend/RSC build and 24-card capture passed in an isolated worktree using the same installed dependencies and current source. Final type checking and ESLint also passed.
- The full unit suite passed 153 files / 1,710 tests with 94.74% line coverage after the application-history cache follow-up. The shared resource-ID module also passed the API consumer tests (44 tests) and package type checking.
- Relevant follow-up tests verify server-row metadata minimization, SSR without media requests, dialog direct URLs/focus, filter state, menu dismissal/locale navigation and rejecting another owner's appended rows.
- The actual Node renderer passed 37 HTTP/runtime/security tests, including font links, rendered library controls, one main landmark, localized no-match state, safe errors and the isolated next-page Flight contract.
- The real local workerd renderer passed 10 tests, including the next-page Flight and recoverable list failure. The pre-existing HTTP/1 pre-header disconnect limitation remains one explicit TODO; explicit Request cancellation is tested separately.
- Neither scan gates nor coverage thresholds were lowered. The registry import-boundary test remains unchanged. Button's existing event/disabled behavior remains in its original wrapper; Server-rendered controls share its style definitions.

## Browser evidence and remaining acceptance work

The earlier comparison used the same local synthetic account, English locale and 50-video/tag fixture in the SPA and RSC implementation. Before the font fix, header height (80 px), heading position/height, button height, search position/height, card position/dimensions/padding and footer dimensions matched. Glyph widths differed; source inspection found the missing font stylesheet. The saved screenshots and computed-style comparison explicitly predate that fix and the final controller restructuring.

The actual viewport reported 1829 × 928 despite the attempted viewport override. These artifacts do not prove mobile rendering or exact final visual parity.

1. Finish actual browser checks for the final font and prepared-element controllers: desktop/mobile, Japanese/English, menus, Radix keyboard selection, search/status/tag combinations, both dialog triggers, focus restoration, errors, history and infinite scrolling.
2. Reconcile actual initial browser requests with the full-page budget, including any ancestor metadata loaded during revalidation. The static capture alone does not prove browser resource equality.
3. Verify loaded-page retention through actual RSC patches. Same-view revalidation now preserves and refreshes appended rows in real React Router tests, but those tests do not exercise the browser Flight decoder. An owner-scoped document cache now retains rows across application route unmounts in real-router tests. Actual browser scroll restoration, document-crossing history and loaded-range retention across locale changes remain unproven.
4. Revisit the public document header/accordion changes for design and interaction parity. The authenticated library comparison does not cover them.
5. Complete same-condition total transfer/CPU/hydration measurements and remaining owner/late-Flight/BFCache cases across all migrated routes.
6. Finish parent/child acceptance after integrating the dashboard/shared presentation corrections into parent PR #1830. That integration is now present; neither draft represents completion of the broader route migration.

Browser control moved to the user during the earlier infinite-scroll check. The next browser command reported the hard stop, and no browser command has been issued since. HTTP investigation then exposed the visible-route replacement problem; the dedicated resource route now has actual Node and workerd proof, but its final browser behavior remains unverified.

## Upstream CI dependency

Dashboard PR #1830's frontend build, unit, coverage, lint/type and Storybook checks passed at its old head, but overall CI failed in image security checks. Foundation run 46272267633 attempt 2 is terminal with failure at the web-image scan. The full native job log identified old Go stdlib vulnerabilities inside `drizzle-kit` / `@esbuild-kit/core-utils` esbuild binaries. Foundation PR #1824 now installs Web production dependencies into an empty tree and omits optional database tooling. Its AMD64 image passed local startup/security checks and the unchanged strict scan (zero remaining HIGH/CRITICAL); new native CI remains required. The fix is inherited through #1825 and #1830 into this branch. No deployment was made.

## Integrated source verification with pinned tools

The full library branch after inheriting the public navigation/runtime fixes
was verified at source revision `fcf2ceaef6f805ac4a7b4316cbc60093a556ca69`.
The isolated build contains the tracked source overlay from that revision;
its underlying worktree base remains `20b3dcf4`. There are no changed source
paths outside the copied web/trpc/validation directories relative to that base.

Final checks explicitly used Node 26.13.1 and npm 12.2.3. npm was downloaded
with the Dockerfile's committed integrity verification. The initial isolated
check had selected the host's Node 26.12.0; its results were superseded by the
pinned-tool build and runtime checks. One initial build was mistakenly run
in the source worktree and updated generated files; subsequent final builds
ran in the isolated directory. No browser control was taken.

The complete pinned-tool run passed type checking, ESLint, the frontend/RSC
build, 153 unit files / 1,702 tests (94.70% lines), 36 Node runtime tests,
10 workerd tests with one existing TODO, and 19 asset Worker HTTP tests.
The three browser-dependent asset tests were explicitly skipped locally.
Resolving the parent worker-test merge retained both the delayed complete
Flight test and the new public-masthead case; the integrated workerd run
exercised both.

The same 24-card/tag capture and unchanged 150,000 B limit now report
149,190 B JA / 149,100 B EN for the library. Dashboard values are
144,607 B JA / 143,547 B EN; public document accounting is 3,192 B. These
are build gzip sums under this toolchain, not new browser CPU or production
transfer measurements. The integrated report/receipt are in the artifact
directory. Previous measurements remain historical evidence under their
original source/tool conditions.

Native CI run 46293664926 is still awaiting its complete result. Final
browser parity, history/locale loaded-range behavior and the broader route
migration remain incomplete. No draft was merged and no deployment occurred.

## Application history retains accepted rows

A cache inside the persistent session boundary now remembers prepared row
elements and loaded-page counts for each owner, locale/action, canonical
filter and first page. It uses document memory and a five-minute unused-view
expiry, matching the existing query client's default unused-cache duration.
Changing the verified root owner discards the entire cache, including when
switching back later. It stores no request token or full API page object; a
newly mounted view uses its fresh snapshot for resource requests.

Back navigation can show its previously accepted owned rows while fetching
each loaded page again. Unaccepted pending pages are not remembered. Empty
first-page results keep the controller mounted with an invisible list so
that an obsolete range is cleared; shortened lists discard their removed
rows and metadata. Newly mounted page fetchers use Router-provided identities
rather than reusing an old removed page's fetcher key.

Eight additional real-router tests cover route unmount/back restoration and
refresh, filter isolation, owner changes, expiry, pending late replies, empty
results, shortening and a later append after truncation. The existing focus,
wrong-owner, error/retry and complete late-response tests remain in place.
The full pinned-tool run passed 153 files / 1,710 tests (94.74% lines), type
checking and ESLint. The isolated frontend/RSC build and 36 Node / 10 workerd
tests passed, with the one existing workerd HTTP/1 disconnect TODO. Node
verification also asserts that the empty-result controller keeps a hidden
list rather than losing the cache invalidation lifecycle.

The unchanged full-page accounting is 149,892 B JA / 149,786 B EN, below
150,000 B. The small cache is included in that initial closure. These are
synthetic gzip sums, not new CPU/transfer measurements. Reports and source
hashes are saved as `javascript-application-history.json` and
`verification-application-history.json` in the artifact directory.

This proves component behavior in the actual memory Router and server
contracts, not final browser/RSC patch behavior. Browser scroll restoration,
returning after document unload, BFCache cases and locale-switch range
retention remain incomplete. The broader migration is still active.

## Public locale-query integration

The inherited public header now preserves complete query/fragment state,
including subsequent native history/hash events and pricing interval changes.
Pricing SSR also retains all query parameters in script-disabled locale links.
At integrated source `5241b0c534e2254109c1828111e392ee628ec4b5`,
the pinned Node/npm isolated build and 37 Node runtime tests passed. The
unchanged 24-card budget reports 149,893 B JA / 149,789 B EN; public documents
report 3,211 B. The report is `javascript-locale-query-integrated.json` in the
artifact directory. This integration did not add browser execution evidence;
full-suite/history snapshots above retain their own recorded source revisions.

### Original list-error presentation

Source `c5d79e07` corrects a remaining fidelity difference: a videos.list outage now keeps the existing toolbar, filters, upload controls and shared ErrorMessage notification in the results frame. The loader preserves HTTP 503; responses remain private/no-store and upstream error details are not serialized. List admission failures (401/403) still propagate, rather than becoming ordinary results errors. Account/statistics/tag failures retain their route-error handling.

The pinned independent build and lint passed. Focused server tests passed 10 cases including list failure and admission errors. Actual Node checks passed 37 cases; workerd passed 11, including Japanese/English outage controls, with the existing pre-header HTTP disconnect TODO unchanged. Synthetic library gzip accounting is 149,912 B Japanese / 149,808 B English under the unchanged 150,000 B target. Evidence: `artifacts/server-library-fidelity-2026-11-30/verification-list-error.json` and `javascript-list-error.json`. These checks do not prove final browser visual or interaction parity.

## Browser comparison resumed with explicit permission

The user explicitly authorized resumption. Ego Browser compared original application
source `f6b9bb3e` with the latest isolated RSC build `994c227a`, using the same local
50-video/two-tag member fixture. English desktop (1440 × 1000) header, heading, search
and first-card computed geometry/fonts matched. Japanese and English mobile
(390 × 844) heading, search and first-card geometry matched with no horizontal
document overflow. The original SPA locale preference was switched through its
actual language link before the Japanese comparison.

The RSC browser exercised keyboard sort, one-result search, opening the original
tag manager, closing it with focus returned to its trigger, and physical-wheel
pagination from 24 to 48 rows without replacing the visible route or its controls.
These are limited library checks; full route/interaction/history acceptance is
still outstanding. Some emulation screenshots were blank and are excluded as
visual evidence. Saved computed measurements and exact baseline tooling limits
are in `artifacts/server-library-fidelity-2026-11-30/browser-resumed/receipt.json`
(relative to this validation directory). The baseline uses original application
source with shared installed build tools and original Router 7.18.6; it is not an
original-lockfile performance measurement. No implementation source changed.
