> Historical evidence: this report describes the retired server-component experiment at the revisions recorded below. It is not a current setup, test, deployment or acceptance procedure. See [the SPA architecture](../architecture/browser-javascript.md) and [the removal report](rsc-removal-2026-12-05.md).

# Static public documents — 2026-11-29

Partial implementation of #1819, following #1818. This is not completion of the
parent JavaScript minimization project or the complete public-site migration.

## Implemented

Japanese and English landing pages, guide indexes, authored guides, terms, privacy, refund and
legal notices now use a build-only renderer with a native document navigation.
They retain their existing page content, localized links, JSON-LD and shared
styles. Their HTML contains no SPA entry or application module preloads. React
is used at build time only; these documents are not hydrated. Links from the
application into these documents perform a document navigation.

The sole browser entry implements existing aggregate analytics respecting DNT and GPC
and remembers an explicitly selected language, retries media, and synchronizes
the selected pricing interval with its URL. It imports no React, Router,
Query, authentication, Markdown, math, chart or media-processing runtime. All
document text and links remain available without that entry; audience selection uses its small DOM controller. Localized title, description,
canonical and alternate-language metadata are emitted at build time, including
when the static files are served without the Cloudflare HTMLRewriter.

## Evidence

- Full web build (including RSC) and TypeScript checks passed.
- Changed-file ESLint passed.
- Three public-template/route/metadata tests passed; the existing JavaScript
  accounting and performance-fixture tests also passed.
- Existing legal-page and translation-key unit checks: 12 tests passed.
- [Build accounting](static-public-2026-11-29/build-budget.json): guide index,
  guide, terms, pricing and landing documents each require 2,200 bytes of individually gzipped JavaScript,
  with no forbidden dependencies. Earlier pre-migration accounting was about
  398–411 kB. These are build measurements, not observed wire bytes or CPU/CWV.
- The lowered regression ceilings now enforce the actual exit budgets (10 kB
  for guides, 5 kB for legal) and forbid application dependencies for these
  document routes. Server-only page modules are no longer counted as browser
  route entry chunks, because their HTML no longer executes those chunks.
- [Browser evidence](static-public-2026-11-29/browser.json): real local workerd
  HTML rendered the English guide and terms with JavaScript disabled through
  CDP. A native guide link navigated from index to article while execution was
  disabled; article sections and all terms sections were exposed in the
  accessibility tree. With JavaScript enabled the guide index loaded only the
  small public-document JS entry. The browser's resource API reported zero
  encoded bytes for that local load, so no wire-byte claim is derived from it.

## Landing follow-up

The landing page also uses the static renderer. Audience examples use native
`details`/`summary` disclosures, the demo video exposes native controls from the
first HTML response, and a direct media link remains usable without JavaScript.
The small browser enhancement preserves playback analytics and failed-media
retry. The free-plan section reads the shared domain `PLAN_CATALOG` at build
time, exactly the source the API uses for free entitlements; Stripe only updates
paid prices. Publishing changed free entitlements therefore requires rebuilding
the frontend alongside the API release. Paid pricing now reads the live API on each request; it has not been
substituted with build-time prices. See the pricing follow-up below.

[Landing browser evidence](static-public-2026-11-29/landing-browser.json) verifies
English native video playback, a Japanese 390px viewport without horizontal
overflow, static free limits, pointer disclosure while script execution is
disabled, and keyboard disclosure separately with execution enabled. A stale
local workerd asset manifest initially returned 404 for rebuilt assets; that
harness was stopped and restarted. Only the fresh-harness observations are used
for styled rendering and successful asset-load evidence. Local JS/CSS returned
200 and the browser reported 2,010 encoded bytes for the sole JS request; this
single observation is not the full #1817 before/after CPU benchmark.

Full web/RSC build passed. Landing/free-plan/media unit tests: 11 passed.
Public template/metadata tests: 3 passed. Desktop/mobile screenshots were
visually inspected locally; native media controls and the native navigation
were visible. The landing regression ceilings now enforce the 20 kB exit
budget and forbid application runtime dependencies.

## Pricing follow-up

Pricing is HTML-only request-time SSR. The RSC entry validates and fetches the
live API catalog and this request's session/account, then uses the plugin's
supported cross-environment import to render in the SSR environment. It adds no
React bootstrap. The prebuilt localized document supplies CSS, metadata and the
small shared enhancement; marker replacement swaps its entire root content for
the live view. Cloudflare explicitly routes pricing to the renderer; Node also
bypasses static lookup for pricing and redirects the `.html` alias to the live
URL. On-premises feature policy continues to reject the billing routes.

Native radio controls select the monthly/yearly grids from the same live catalog.
CSS alone switches prices and purchase forms, including with JavaScript disabled.
The small enhancement synchronizes the URL and language links when JavaScript is enabled. Anonymous
visitors receive signup links with their pricing return URL. Free subscribers
receive checkout forms; paid subscribers manage changes through portal forms.
The server checks Origin, content type, duplicate fields, an 8 KiB retained-body
limit, session and paid lookup keys before invoking existing tRPC mutations.
Oversized request bodies are drained without retaining additional bytes to
avoid an incoming-stream cancellation race in node-fetch-server. API permission
denials remain 403 and secret upstream errors are not rendered. Redirects accept
only HTTPS Stripe checkout/portal hosts. Responses are private/no-store.
`VIDEOQ_PUBLIC_ORIGIN` explicitly configures a Node deployment's public CSRF
origin behind TLS termination; it does not trust forwarded headers.

Validation: Node HTTP/security/bootstrap tests **25 passed**; workerd tests
**7 passed, 1 existing expected-failure TODO** for HTTP/1 disconnect notification;
existing pricing and translation unit tests **24 passed**; JavaScript/template
and fixture tests **8 passed**. Typechecks and changed-file lint passed. The
complete build and final SSR build succeeded. Tests use changed synthetic prices
to prove prices came from the API, and exercise checkout/portal redirects with
local fixtures, cross-origin rejection, expired sessions, oversized/invalid
forms, permission errors, API outages and private caching.

[Worker browser evidence](static-public-2026-11-29/pricing-worker-browser.json)
shows yearly navigation and live price text while JavaScript execution is
disabled. Its JS resource status/bytes are zero because scripts were disabled;
these are not successful-transfer measurements.
[Node browser evidence](static-public-2026-11-29/pricing-node-browser.json) shows
free-member checkout forms with yearly lookup keys, subscriber portal forms,
selected-interval labels, language links retaining the interval, and Japanese
390px layout without horizontal overflow. Its single script was served
uncompressed by the bare Node adapter (5,369 encoded bytes); gzip build accounting
is 2,018 bytes. No browser action completed a real Stripe purchase. Desktop and
mobile screenshots were inspected locally.

All public-page JavaScript budget rows now pass their exit limits and dependency
checks. The build report's pricing HTML byte count describes the template, not
the larger request-rendered document. Full HTML/RSC/CSS transfer and CPU benchmark
comparisons remain required; passing JS accounting does not prove those results.

## Application navigation boundary

Whole-suite navigation checks exposed an over-broad home-link change: a logged-in
home is the private dashboard, so its header links must keep application
navigation and loading/error layouts. The header now explicitly preserves router
navigation for authenticated or pending sessions; a known anonymous home link
uses document navigation. Pricing/guide/legal links still unload the app. The
real-router integration suite now checks both behaviors and passes 33 cases,
including leaving a failed application page through a native pricing link.
After that correction, the complete frontend suite passed **133 files / 1,587
tests**. The complete build passed with the corrected navigation boundary.

## Remaining

- Application migration budgets still fail; #1820–#1822 remain.
- #1818 CI and remaining acceptance evidence; this work is stacked after its
  draft PR and does not make those gates complete.


## Matched performance and no-JavaScript matrix

See [the comparative report](static-public-2026-11-29/performance.md) and
[raw summary](static-public-2026-11-29/comparison-summary.json): 48 samples and
60 verified operations, using the pre-public-migration source with an identical
dependency lock. Cold initial JavaScript fell about 99.4%; observed total transfer
fell about 63–73%. Whole-page script counters include extension work and are not
isolated application CPU. The initial document-navigation implementation added API requests during pricing
interval selection. The follow-up uses native radio/CSS selection from the same
catalog, and removes the duplicate landing stylesheet. The original measurements
are retained in `reload-baseline/` for comparison.

The [script-disabled mobile matrix](static-public-2026-11-29/no-javascript-matrix.json)
passed 22 Japanese/English cases for localized h1, HTML language and no document
horizontal overflow. These replace the previously outstanding public display
matrix and initial performance comparison, without asserting a full assistive
technology audit or completion of the application migration.


Validation of the measurement follow-up: frontend coverage **136 files / 1,610
tests passed**, overall line coverage 94.96%; full web lint, typechecks, complete
build and **9** JavaScript/fixture/template checks passed. The control preparation
script rebuilt a second worktree and produced identical HTML hashes for all four
measured pages. GitHub's #1818 patch coverage gate now passes. Its on-prem lifecycle
job is still failing because the generated single-server web container became
unhealthy; this is an open runtime acceptance failure, not a green CI result.
The previously built local ARM image remains healthy with the same installer API
and storage-origin settings, so that probe alone does not explain or resolve the
CI image failure. Runtime diagnostics/reproduction must continue in #1818.

## Native interval and stylesheet follow-up

Monthly/yearly radio inputs and CSS now select the two grids rendered from the
same live API catalog. Each grid carries its own correct signup return URL and
checkout interval/lookup key. The optional URL aid adds 182 gzip bytes, making
the shared browser entry **2,200 B**. Selection and checkout forms remain usable
without JavaScript. The landing entry no longer imports its already-included
stylesheet; cold browser samples request only one landing CSS asset.

The refreshed comparison contains 48 samples / 60 operations. All 12 native
pricing operations retain their document; each journey reads the HTML once and
makes only the two initial internal API calls. Pricing journey transfer is
158,119 B cold / 8,648 B warm, versus 467,012 B / 11,381 B for the superseded
reload implementation. Delayed favicon/logo loads are included in those totals.
See the comparative report for limitations and archived reload measurements.

After this change: full lint/typechecks passed, coverage **136 files / 1,610 tests
passed** (94.96% lines), **9** JavaScript/template/fixture tests and **25** Node
HTTP/security tests passed. The complete build passed; workerd remains **7 pass /
1 existing HTTP/1 disconnect TODO**, not a fully passing disconnect test.

## Integration with the latest runtime fixes

Merged base runtime commit `c3b498ef` into this public-document branch. This brings
in expired-session rejection, the explicit home index, normalized directory
Flight paths and correct login return URLs, plus the startup diagnostics from
`9b5cd11c`. Pricing remains request-rendered HTML; public documents still avoid
React hydration and the shared enhancement remains **2,200 B gzip**.

The integrated complete build, full lint/typechecks and frontend coverage passed:
**136 files / 1,620 tests** (94.89% line coverage). Node HTTP/security/pricing
checks: **26 passed**. JavaScript/template/fixture checks: **9 passed**. Workerd:
**7 passed / 1 existing HTTP/1 disconnect TODO**. All public exit budgets and all
baseline regression guards passed; application exit targets remain unmet.

The 48-sample browser performance matrix retains its original source hashes and
was not relabeled as a fresh CPU measurement of this integration merge. The
public enhancement and its build-accounted size are unchanged. Base AMD64 image
startup/CI acceptance remains pending, so #1819 and the parent goal remain open.

## CI follow-up — 2026-11-30

The required Worker browser check exposed a lost saved-language redirect when
public pages stopped hydrating. The small public enhancement now preserves an
English localStorage preference, including query/hash, and explicit language
links synchronize the cookie consumed by the RSC root. The browser check also
switches back to Japanese and verifies storage/cookie consistency.

The build-only pricing fallback previously retained a non-hydrated AppNav, whose
language button could not work. It now uses DocumentNavigation and an explicit
catalog-unavailable/retry state. The request-time pricing renderer still replaces
the full marked body with actual API plans; the fallback does not invent prices.

Storybook navigation cases now distinguish application routes from native public
documents. LP cases exercise native details, rather than the removed React
buttons. Testing Library's synthetic keyboard does not invoke native summary
activation, so the required Worker browser suite additionally uses real
Space/Enter input with JavaScript disabled. All 22 Worker tests passed locally
with the CI Chrome channel. App's 68 stories and Landing's 11 stories passed;
the new remote run must confirm the complete Storybook suite.

The current public shared-JS gzip sum is 2,317 bytes (previous measurement was
2,200 bytes). Earlier transfer/CPU artifacts describe their recorded source,
not a new measurement of this follow-up. Full web/RSC build and local HTTP
security/pricing checks passed; this does not waive the runtime PR's gates.

## Audience presentation fidelity correction

The earlier native `details` audience conversion changed the existing design
and selection behavior. It has been reverted to the original left-hand button
group and right-hand detail card, including its shared guide links. The legacy
React screen retains its state-driven selection. Static documents render the
same content and use a small delegated DOM controller to show one panel and
update `aria-pressed`; they do not mount React. Native button activation keeps
keyboard Enter/Space behavior without custom key handlers. FAQ disclosures,
which already existed in the original screen, are unchanged.

Seven focused tests pass, including switching actual static markup without
React event handlers and selecting an audience in the legacy React screen.
The earlier accordion screenshots, no-JavaScript audience-toggle checks and
performance evidence do not establish acceptance of this corrected version.
Without the browser entry the initial audience remains visible and all guide
links remain usable, but audience buttons do not switch panels.

Final visual/keyboard browser comparison is outstanding. The simplified public
header and native video control replacement still require fidelity work; this
change does not accept the whole public-page design or the broader migration.

The corrected full frontend/RSC build, type checking and ESLint passed. The
unchanged public-entry gzip accounting is 2,429 B, below each public route's
existing budget. This is build accounting rather than browser execution or
wire-transfer evidence. The report is saved in
`static-public-2026-11-29/audience-fidelity/javascript-budget.json`.

## Shared public masthead correction

The simplified document navigation has been replaced with the existing
`AppHeaderView`, `BrandLogo`, language selector and hamburger button, including
the same masthead CSS and menu icons. Anonymous primary links match the
existing application header (home and pricing when enabled); login, languages
and signup use their original placements. Locale links preserve the pricing
query and current fragment. The static page does not import the application
header's authentication/query providers into browser JavaScript.

A small DOM controller owns expansion, backdrop dismissal, language outside
click, Escape focus restoration, pageshow reset and measured header offset.
The controller test operates server-rendered markup without React mounting.
Type checking, ESLint, the complete frontend/RSC build, eight focused tests and
29 HTTP/runtime/document tests passed. Public initial-JS accounting is 2,882 B
with unchanged limits; no React/Router application bootstrap was added.

This is implementation and automated behavior evidence, not final browser
visual parity. Native video controls still require comparison/restoration.
Session-dependent public navigation (including authenticated pricing),
script-disabled mobile navigation and actual mobile/desktop keyboard behavior
remain acceptance work; the earlier simplified-header screenshots cannot
prove this version.

## Original video overlay restored

The static landing now uses the same `LandingDemoVideo` markup and initial
state as the existing application: poster, custom play overlay and no native
controls until playback starts or is blocked. The former always-visible
native controls and ordinary file link were removed. Static rendering adds
initially hidden localized failure/blocked messages and a retry button with
the original icon. A file link is available only in `noscript`. The page keeps
`preload="none"`, inline playback and localized caption tracks.

The small public controller calls native media APIs and updates these prepared
elements without mounting React. A failure hides the overlay and offers retry;
retry resets controls and messages before calling `load()`. A rejected play
promise exposes controls and the original blocked-playback text. A superseded
rejection cannot overwrite a subsequent retry. Existing play/completion
analytics remain attached to the actual media events.

Twelve focused tests passed, including existing React player behavior, static
markup playback/error/retry/blocked transitions and a late-rejection case.
These tests mock media APIs and do not prove real playback, caption rendering
or final visual parity in a browser. The earlier native-control screenshots
and script-disabled media matrix are superseded, not reused as acceptance.
Session-dependent public navigation and final browser verification remain
outstanding.

The corrected full frontend/RSC build, type checking and ESLint passed. Public
entry accounting is 2,957 B with unchanged caps, saved under
`static-public-2026-11-29/video-fidelity/javascript-budget.json`. This is not a
new browser CPU or real-media measurement.

## Authenticated pricing navigation

Pricing now supplies its already-read session and account admin flag to the
shared document masthead. Logged-in pages render video/course/settings links
and logout, hide signup, and expose admin navigation only for an admin. No
additional session/account requests or client auth/query providers were added.
Anonymous build-only documents still use anonymous navigation; session-aware
behavior on those documents remains separate acceptance work.

A small logout module uses the existing same-origin JSON sign-out endpoint,
a bounded request timeout and the existing cross-tab auth notification. Both
logout buttons are disabled for one pending request. Failure keeps the user
on the page with a localized error and re-enables retry; success notifies
other tabs and navigates to the localized login page.

The DOM test covers duplicate prevention, failure, retry and the successful
notification/navigation protocol. The actual Node renderer additionally
checks anonymous/member/admin pricing documents, including private caching
and not serializing the account data. Thirty Node HTTP/runtime/document tests
passed. Full frontend/RSC build, type checking and ESLint passed; public-entry
accounting is 3,212 B with unchanged limits. These are automated/local checks,
not final browser acceptance or fresh CPU/production transfer measurements.

## Script-disabled basic navigation and template fallback fix

The shared document masthead now includes a `noscript` navigation with normal
localized home/pricing/guide/login/signup/language links. It wraps independently
of the collapsed desktop/mobile menus, so it needs no expansion controller.
It is omitted from the displayed interface when scripting is enabled. This
does not add public browser JavaScript or enable logout without JavaScript.

The built-file check caught a separate pipeline defect: prerendering removed
the first `noscript` *after* inserting page content, deleting its new fallback
and leaving the generic multilingual landing fallback behind. Template
cleanup now happens before insertion, preserving both navigation and media
fallbacks. A regression test verifies both survive, including pricing body
markers and literal replacement characters.

The full build, type checking, ESLint, two masthead tests, four template tests
and ten pricing/document HTTP tests passed. Parsing all 22 built public
documents with scripting disabled found usable ordinary fallback links and
confirmed the stale template text is absent. This is structural artifact
evidence, not a mobile browser layout or keyboard test. The script and reports
are in `static-public-2026-11-29/noscript-navigation/`; run the checker from
the repository root after a build. Public JS accounting remains 3,212 B with
unchanged budgets.

Authenticated static-document navigation still needs a cache-safe design.
The final real-browser acceptance, no-script mobile overflow, CPU/transfer
measurements and the broader migration remain incomplete.

## Request-specific navigation on static public documents

Guide and legal documents retain build-time bodies. Node, Worker and nginx
route requests with an actual Better Auth session cookie through the renderer
for a request-specific masthead; anonymous requests and lookalike cookie
values stay on the static path. Root requests retain the existing anonymous
landing/private dashboard distinction. File aliases and slash redirects are
covered, and assets/private URLs are excluded from this public-document rule.

The server reads the trusted static document with a 1 MiB bound, resolves the
session/account per request, renders the existing masthead and replaces exactly
one matching header. It does not mutate the source asset, serialize account
objects, add browser auth/query providers or cache a user's header. Individual
responses are `private, no-store` without the static ETag. A session lookup
failure uses anonymous navigation; an account lookup failure hides admin links
while retaining verified-session navigation. Public articles remain readable
during API outages, with an operational header/log marking the lookup failure.
Missing/oversized/malformed templates fail safely instead of leaking their body.

Validation at the public-document branch:

- Full frontend/RSC build, type checking and ESLint passed.
- Full unit/coverage run passed 139 files / 1,626 tests, 94.46% lines.
- Required Node runtime suite passed 33 tests, including five public-navigation
  cases covering role/locale concurrency, identical static main content, no
  anonymous API calls, unchanged subsequent anonymous responses, HEAD, aliases,
  outages, redirects and oversized/malformed document rejection.
- Local workerd passed eight tests with its one existing HTTP/1 disconnect TODO.
  The added case checks actual personalized public responses and static reuse.
- An AMD64 image assembled from the already-tested runtime base and the current
  cloud build passed nginx private/static routing, lookalike-cookie exclusion,
  unchanged articles, anonymous isolation and API-outage readability. The
  ordinary image startup/CSP/shutdown smoke also passed before tightening the
  cookie matcher; the final routing test passed with the exact final matcher.
- Public JS accounting remains 3,212 B under unchanged budgets.

The image check used local AMD64 emulation on an ARM host and a cloud-build
overlay, not a fresh full production Dockerfile build or native CI result.
Evidence and hashes are in `static-public-2026-11-29/personalized-navigation/`.
No deployment was performed. New native CI, real-browser visual/keyboard
checks, focus/history refresh across auth changes and equivalent-condition
CPU/transfer measurements remain unproven. Earlier anonymous-only performance
results are not measurements of the authenticated document path.

The asset Worker HTTP suite also passed 19 tests. Its three existing
browser-dependent cases were explicitly skipped locally, not counted as
passes. The old blanket ban on `noscript` now checks for the intentional page
navigation fallback and absence of stale generic fallback text; the one-H1
and script-policy assertions remain. CI keyboard cases now target the restored
audience buttons, script-disabled navigation and actual language-menu opening
instead of the superseded accordion/visible language link. CI still enables
these cases; their updated browser execution remains unverified locally.

## Locale links preserve query and fragment state

The original application header preserves `location.search` and
`location.hash` when changing language. The document header previously
retained only its prepared interval query and the current fragment, losing
extra parameters such as source and billing cancellation state. The small
public controller now copies the complete current search and fragment.
Subsequent interval changes update that one parameter while retaining the
others. Pricing's SSR model also passes the original query to both the normal
and `noscript` locale links, so the request-time fallback works without JS.

The focused masthead test checks initial locale links and a later interval
change with source, billing and fragment state. The actual Node renderer
checks those query parameters in the returned script-disabled locale link.
Two focused tests, 34 Node runtime tests, type checking, ESLint and the full
frontend/RSC build passed with Node 26.13.1 / npm 12.2.3. Public JS accounting
is 3,211 B under unchanged caps, recorded in `locale-query/` below. No browser
interaction was performed; final visual/keyboard acceptance remains pending.

Locale-link synchronization also runs after `hashchange`, `popstate` and
`pageshow`, and is reused by pricing interval changes. The focused test
checks a later source/query change and a later fragment change, so links do
not retain their first-load state after native history navigation. This
follow-up uses the same pinned toolchain and passes the same focused, build
and Node checks. Its current receipt supersedes the earlier 3,200 B entry.
