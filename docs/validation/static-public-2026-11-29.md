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
  guide, terms and landing documents each require 2,009 bytes of individually gzipped JavaScript,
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
the frontend alongside the API release. Paid pricing remains a live server-read
requirement and has not been substituted with build-time prices.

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

## Remaining

- Pricing server-fetched live catalog, interval selection and purchase/portal
  flows; preserve authentication and existing API authorization contracts.
- Mobile visual/keyboard review and full English/Japanese browser matrix.
- Before/after browser CPU and total transfer measurements under the #1817
  conditions. Pricing and all application migration budgets still fail.
- #1818 CI and remaining acceptance evidence; this work is stacked after its
  draft PR and does not make those gates complete.
