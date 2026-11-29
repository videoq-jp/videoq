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

The identity component is an initial implementation, not an accepted lifecycle
boundary. It hides content while checking changed sessions and handles focus,
visibility, storage events, expiry and page restoration. Full authentication and
route-cache ownership must be validated and completed before release.

## Current checks (updated 2026-11-30)

- RSC build, application typechecks and standalone lint passed after the route split.
- Focused server/session tests: **13 passed**. Budget accounting tests: **8 passed**.
- Local workerd: **7 passed / 1 existing HTTP/1 disconnect TODO**.
- Node HTTP/security/pricing: **26 passed**, including actual account/video content
  and localized document titles. Earlier full frontend and workerd results are
  historical; they are not a new full-suite run of this revision.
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
- Current individual gzip sums: Japanese **124,155 bytes**, English **123,888
  bytes**, including language-route discovery dependencies. Both are below the
  150,000-byte dashboard cap, with no forbidden legacy/auth/query/i18n/chart/media
  modules in the closure. Other unmigrated pages still miss their final targets.
- A real Ego browser against the synthetic local workerd fixture downloaded
  exactly the nine files in the English budget closure. English → Japanese →
  English retained account content, titles and language. This verifies dependency
  accounting and navigation, not compressed production transfer or CPU savings.
- At 390 CSS pixels the page had no horizontal overflow; visual inspection
  prompted a stacked mobile greeting/action layout, then confirmed the fix.
  Evidence: [browser](server-dashboard-2026-11-30/browser.json),
  [build accounting](server-dashboard-2026-11-30/javascript-budget.json).

## Remaining before dashboard acceptance

- Complete guide preference, navigation into/out of legacy routes and logout
  checks. Initial bootstrapping, language round trips and responsive presentation
  have been checked against the synthetic fixture.
- Finish persistent identity ownership across route changes/cached Flight data;
  test account switching, expiry, API failure, hidden/restored pages and BFCache.
- Revalidate Server-owned dashboard data after focus and relevant mutations;
  identity verification alone must not leave counts/profile/video state stale.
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
