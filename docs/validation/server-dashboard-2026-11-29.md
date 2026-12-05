> Historical evidence: this report describes the retired server-component experiment at the revisions recorded below. It is not a current setup, test, deployment or acceptance procedure. See [the SPA architecture](../architecture/browser-javascript.md) and [the removal report](rsc-removal-2026-12-05.md).

# Server dashboard — 2026-11-29

Work in progress for #1820, on a development branch stacked after #1825. This is
not acceptance of the complete dashboard migration, the other dynamic pages, or
the parent JavaScript minimization goal.

## Implemented

Authenticated home now reads account, video list, status counts and course count
on the server in one API batch, followed by the owned course's question-history
check when needed. Session reads and loader/render reads are memoized only in
the current request scope. The loader returns page metadata; it does not put the
account or the other full API results into client-visible loaderData.

Server Components render the greeting, getting-started steps, counts, menus,
usage/limits and recent videos in Japanese/English. Server-only i18next instances
provide translations without a browser i18n provider or shared mutable language.
The initial HTML contains the actual account/video content and does not preload
the transitional LegacyApp leaf. Existing authorized API procedures and the
pure course/progress rules remain the source of business behavior.

Small Client modules own application links, explicit language preference,
logout/identity checks, dismissal persistence and local timezone display. The
initial time text is labeled UTC; the client formats the user's local timezone.
The browser receives subject/expiry for identity checks and the account key
needed to retain the existing guide preference, rather than the full account
response. Pricing links continue to cross into a native public document.

The identity boundary now lives in the persistent root, surrounding both the
Server dashboard and transitional Client pages. The root loader revalidates on
every navigation and returns only identity/expiry, a request snapshot ID and UI
labels. It shares the request's session read with page loaders. Public auth/share
pages and unknown URLs do not gain a dependency on the session API.

On focus, visibility restoration, session storage notifications or expiry, the
boundary hides old content and calls React Router's `useRevalidator`. A committed
new root snapshot makes same-account data visible; promise completion alone does
not. This refreshes Server-owned profile/count/video content as well as checking
authentication. A changed document owner is hidden before paint and forces a
full reload, including when navigation passes through transitional/public pages.
Expired private routes use a native document redirect. Root API failures render
a safe localized error, replacing private content. Transitional logout also
signals the root before sending its request and rechecks if logout fails.

This is still not full dashboard acceptance: actual BFCache restoration and the
remaining interaction/performance cases below require further evidence.

## Current checks (updated 2026-11-30)

- Full web/RSC build, application typechecks and standalone lint passed.
- Complete frontend suite: **139 files / 1,642 tests passed**, line coverage
  **94.51%**. Focused server/session/API tests: **61 passed**.
- Local workerd: **7 passed / 1 existing HTTP/1 disconnect TODO**.
- Node HTTP/security/pricing: **26 passed**, including actual account/video content
  and localized document titles. These HTTP and workerd suites were rerun after
  the persistent-root changes.
- Dedicated Japanese/English dashboard route modules isolate legacy Client
  references. The legacy ServerComponent imports its Client leaf dynamically, so
  route metadata does not pull the legacy app's dependencies into discovery.
- Application links disable eager discovery. Language links retain framework
  discovery: disabling it reproduced a blank root navigation from English;
  changing route discovery to initial mode alone did not fix that behavior.
- Build accounting now captures the actual framework discovery response for the
  rendered discovery links, resolves its Client references through Vite's emitted
  asset manifest, and adds their static imports to the same gzip/module budget.
  Missing discovery evidence or unknown references fail the check. Inline scripts,
  literal bootstrap imports and the separate RSC client graph remain included.
- Current individual gzip sums: Japanese **124,811 bytes**, English **124,404
  bytes**, including language-route discovery dependencies. Both are below the
  150,000-byte dashboard cap, with no forbidden legacy/auth/query/i18n/chart/media
  modules in the closure. Other unmigrated pages still miss their final targets.
- A real Ego browser against the synthetic local workerd fixture downloaded
  exactly the eleven files in the updated English budget closure. English → Japanese →
  English retained account content, titles and language. This verifies dependency
  accounting and navigation, not compressed production transfer or CPU savings.
- At 390 CSS pixels the page had no horizontal overflow; visual inspection
  prompted a stacked mobile greeting/action layout, then confirmed the fix.
  Evidence: [browser](server-dashboard-2026-11-30/browser.json),
  [build accounting](server-dashboard-2026-11-30/javascript-budget.json).
- Updated session evidence: [browser](server-dashboard-2026-11-30/session/browser.json)
  and [current build accounting](server-dashboard-2026-11-30/session/javascript-budget.json).
  Local browser checks covered a refreshed profile/counts, tab return, legacy
  library round trip, account change while on that library, API outage, expired
  private-route redirect, failed logout recovery and successful logout. Frame
  sampling did not observe the other identity's content before document reload;
  unit checks also require it to be hidden before layout effects complete.
- A native history return worked with `navigation.type=back_forward`, but the
  document's persisted pageshow listener did not run: this was not evidence of
  actual BFCache restoration. The synthetic persisted-page event is unit-tested.

## Remaining before dashboard acceptance

- Complete the remaining interaction acceptance. Guide dismissal persistence,
  legacy navigation, logout, account switching, expiry, API failure and tab return have
  been checked with synthetic local users; production sessions were not used.
- Prove actual BFCache restoration behavior and further adversarial stale/inflight
  Flight responses. Do not treat a normal history document load as BFCache proof.
- Verify relevant mutation-to-server refresh behavior as settings, upload and
  other dynamic routes move out of the transitional Client app. Returning to the
  current dashboard already reruns its Server reads; mutations must preserve it.
- Capture matched before/after browser transfer, CPU and interaction evidence.
  The current budget establishes the built dependency closure and gzip sum; local
  browser resource matching does not establish production performance.
- Migrate shared courses, lists, detail, settings and admin with their appropriate
  interaction islands; this first home route does not complete #1820.
- Keep the base CI/native installer lifecycle gates and known workerd limitation
  visible. The AMD64 library failure is fixed locally in the base PR; this branch
  does not waive its CI acceptance.

## Base CI observation

The native lifecycle job in run 46272267633 completed its web image build
successfully (image `sha256:c137c0b303574d0623ca839a0eb72b52a09141e99650bb096d8df2aff8c4fcf5`).
The combined build step failed because the API image's OpenSSL test attempted to
bind an occupied address (`70-test_sslrecords.t`, `BIO_bind: Address in use`).
Artifact 15315084814 retains the component logs. Later web smoke/install gates
were skipped, so this is not full native acceptance of the runtime PR.

The failed native lifecycle job was rerun after inspecting the retained component
logs and confirming the port-bind collision. Attempt 2 is running; its later
smoke/install/security gates remain unproven until that attempt completes.

Framework reference: https://reactrouter.com/api/hooks/useRevalidator documents
focus-driven revalidation and its promise-returning API. Mutations should use
framework action revalidation as the remaining Client routes are replaced.

## Guide and CI follow-up

Guide dismissal now keys its visit-local fallback by account, preserving multiple
accounts independently when storage is blocked. Component tests cover saved
preferences, remounts, cross-tab dismissal and blocked storage/account changes.
The browser confirmed a member's dismissal survived reload while the admin's
guide remained visible. Only the two synthetic preference keys were restored at
the end of that test.

The delayed-auth fixture lets a previous authentication call remain active while
a newer refresh displays the updated profile and counts. The old auth call then
finished and the fresh root snapshot remained unchanged; no old visible heading
was observed by frame sampling. The old Flight stream's complete delivery was
not independently tracked, so the wider delayed-Flight requirement remains open.
The old API call was not cancelled by local workerd HTTP/1 ingress, consistent
with the separately retained disconnect TODO. Unit tests additionally cover late
refresh failures, old promise completion, hidden tabs and refresh timeouts.

Fresh results: 141 frontend files / 1,653 tests passed, line coverage 94.58%;
SessionBoundary's reported line coverage is 100%. This is local evidence; the
remote Codecov patch check must still confirm its own gate. Saved evidence:
[guide/race browser](server-dashboard-2026-11-30/guide-and-races/browser.json) and
[current build accounting](server-dashboard-2026-11-30/guide-and-races/javascript-budget.json).
The new gzip sums are JA 124,830 B / EN 124,423 B for home, with the 150,000 B cap
unchanged. Public-document shared JS is now 2,317 B after saved-locale support.

The failed PR Build check was traced to a missing saved-language redirect in
native public documents, while Storybook still clicked pricing as an internal
SPA route and expected removed LP buttons. Public fixes are backported to the
parent PR #1825. Saved-locale and native details are exercised against emitted
Worker HTML, including real keyboard input with scripts disabled. Local Worker
checks now pass 22/22 and HTTP/security/pricing 26/26. A complete Storybook run
first passed 65 files and identified the remaining stale LP cases; App 68/68 and
the repaired LP file 11/11 passed separately. New CI must confirm all 66 files.

## Complete delayed Flight and cache policy

The test-only web Worker now buffers a complete renderer Flight body behind a
bounded release gate. Its Node test requires an encoded 200 response containing
real fixture account/video data, and verifies the HTTP response cannot arrive
before release. A timer keeps the controlled gate live in workerd; a bare
externally-resolved promise can be rejected as a response that will never finish.

`apps/web/scripts/fixtures/complete-flight.browser.mjs` exports a reusable Ego
verification function. Run it with the existing goal's Page, local test origin
and a unique case ID. In one invocation it installs an init script, waits for the
root's check listener, and deliberately detaches one old request's abort signal.
This adversarial transport is never used by the application or deployed Worker.
It reads a clone of the complete old response before returning it to the router.

The browser test and a repeat through the saved helper both passed. The held
response was **12,500 bytes / HTTP 200**; the browser read exactly that byte count
after the original router signal was aborted. Before release, old content stayed
hidden and the latest refresh waited. After processing, the latest profile and
root snapshot were visible; frame sampling did not observe an old visible
heading. Evidence: [complete Flight](server-dashboard-2026-11-30/complete-flight/browser.json).
This supersedes the earlier auth-only completion limitation for this buffered
same-account scenario. It is not a claim that every identity/streaming race or
browser engine has been exhausted.

The browser supplied explicit BFCache rejection reasons on native history
return: `MainResourceHasCacheControlNoStore`,
`JsNetworkRequestReceivedCacheControlNoStoreResource`, and
`BrowsingInstanceNotSwapped`. The production no-store policy was preserved.
[Cache policy evidence](server-dashboard-2026-11-30/complete-flight/bfcache-policy.json)
explains why persisted restoration remains unobserved in Ego; ordinary history
return and synthetic persisted events are separately verified.

The new remote Build and complete Storybook checks passed. Codecov's remaining
patch failure was traced to synthetic `scripts/fixtures/rsc-api.mjs` being
included in application coverage by unit imports. Its workerd-only branches were
reported as application misses. Fixtures now follow the existing exclusion for
non-application stories/worker harnesses, while mandatory runtime tests remain.
Thresholds were not lowered and application modules were not excluded. A server
render test also requires guide instructions without reading browser storage.
The complete frontend suite now passes **141 files / 1,654 tests**, with reported
application line coverage **95.07%**. The next remote patch check remains the
acceptance authority. [Scope evidence](server-dashboard-2026-11-30/complete-flight/coverage-scope.json).

## Existing presentation restored in the dashboard parent PR

The parent branch now includes the shared presentation corrections previously
only present in the library child: existing masthead/footer, guide, stats,
actions, usage, recent-video sections and button styles. The legacy components
and Server dashboard use the same view implementations. Small client
controllers attach behavior to prepared server elements. The original font
stylesheet and preconnect links are restored as well.

At this stage the dashboard itself owns the shared shell; the library child
moves that ownership to its application layout. This preserves one shell and
one main landmark in each branch, without bringing the library implementation
into the dashboard PR. Runtime image packaging fixes are also inherited through
the public-document parent.

The parent full build, type checking, ESLint, six focused controller tests and
26 Node HTTP/runtime tests passed. The complete parent unit suite passed
142 files / 1,656 tests. Its unchanged initial-JS accounting is
142,721 B (JA) / 141,677 B (EN), below 150,000 B. This is synthetic build
accounting, not measured browser CPU or production wire transfer. Final
browser visual/interaction parity and the broader migration remain unproven.
