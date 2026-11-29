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

## Current checks

- Complete web/RSC build, typechecks and lint passed.
- Frontend suite: **137 files / 1,626 tests**, line coverage 94.72%.
- Six new server tests exercise one-request reuse/batching, concurrent account
  and language isolation, anonymous/expired native-document redirects, preserved
  API rejection and independent server translations.
- Node HTTP/security/pricing: **26 passed**. Root checks require an actual h1 and
  video content, no unused account email/session secrets and no LegacyApp preload.
- Local workerd: **7 passed / 1 existing HTTP/1 disconnect TODO**; it also requires
  actual home content in both languages rather than just a loading response.

## Remaining before dashboard acceptance

- Verify actual browser bootstrapping, responsive presentation, guide preference,
  timezone/language changes, navigation into/out of legacy routes and logout.
- Finish persistent identity ownership across route changes/cached Flight data;
  test account switching, expiry, API failure, hidden/restored pages and BFCache.
- Revalidate Server-owned dashboard data after focus and relevant mutations;
  identity verification alone must not leave counts/profile/video state stale.
- Account for the actual RSC HTML, bootstrap imports and client module graph in
  the dashboard budget. The current dashboard budget still starts from the old
  SPA shell and cannot establish the new route's JavaScript size. Capture matched
  browser transfer/CPU/interaction evidence before tightening the exit budget.
- Migrate shared courses, lists, detail, settings and admin with their appropriate
  interaction islands; this first home route does not complete #1820.
- Keep the base CI/native installer lifecycle gates and known workerd limitation
  visible. The AMD64 library failure is fixed locally in the base PR; this branch
  does not waive its CI acceptance.
