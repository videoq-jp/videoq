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
and remembers an explicitly selected language. It imports no React, Router,
Query, authentication, Markdown, math, chart or media-processing runtime. All
content and navigation work without that entry. Localized title, description,
canonical and alternate-language metadata are emitted at build time, including
when the static files are served without the Cloudflare HTMLRewriter.

## Evidence

- Full web build (including RSC) and TypeScript checks passed.
- Changed-file ESLint passed.
- Three public-template/route/metadata tests passed; the existing JavaScript
  accounting and performance-fixture tests also passed.
- Existing legal-page and translation-key unit checks: 12 tests passed.
- [Build accounting](static-public-2026-11-29/build-budget.json): guide index,
  guide, terms, pricing and landing documents each require 2,018 bytes of individually gzipped JavaScript,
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

Interval links and language links preserve month/year in the URL. Anonymous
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

- Apply the measured follow-ups in the public performance report: native pricing interval selection and duplicate LP CSS removal, then verify their effects.
- Application migration budgets still fail; #1820–#1822 remain.
- #1818 CI and remaining acceptance evidence; this work is stacked after its
  draft PR and does not make those gates complete.


## Matched performance and no-JavaScript matrix

See [the comparative report](static-public-2026-11-29/performance.md) and
[raw summary](static-public-2026-11-29/comparison-summary.json): 48 samples and
60 verified operations, using the pre-public-migration source with an identical
dependency lock. Cold initial JavaScript fell about 99.5%; observed total transfer
fell about 63–72%. Whole-page script counters include extension work and are not
isolated application CPU. Pricing document reloads add API requests and worst-case
cold navigation cost; native interval selection from the already-fetched catalog
is therefore still required. Inspection also found redundant LP CSS delivery.

The [script-disabled mobile matrix](static-public-2026-11-29/no-javascript-matrix.json)
passed 22 Japanese/English cases for localized h1, HTML language and no document
horizontal overflow. These replace the previously outstanding public display
matrix and initial performance comparison, without asserting a full assistive
technology audit or closing the remaining pricing/CSS work.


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
