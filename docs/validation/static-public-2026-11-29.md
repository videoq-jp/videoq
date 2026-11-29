# Static public documents — 2026-11-29

Partial implementation of #1819, following #1818. This is not completion of the
parent JavaScript minimization project or the complete public-site migration.

## Implemented

Japanese and English guide indexes, authored guides, terms, privacy, refund and
legal notices now use a build-only renderer with a native document navigation.
They retain their existing page content, localized links, JSON-LD and shared
styles. Their HTML contains no SPA entry or application module preloads. React
is used at build time only; these documents are not hydrated. Links from the
application into these documents perform a document navigation.

The sole browser entry implements consent-aware existing aggregate analytics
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
  guide and terms each require 1,781 bytes of individually gzipped JavaScript,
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

## Remaining

- LP native interactions, demo playback and free-plan catalog rendering.
- Pricing server-fetched live catalog, interval selection and purchase/portal
  flows; preserve authentication and existing API authorization contracts.
- Mobile visual/keyboard review and full English/Japanese browser matrix.
- Before/after browser CPU and total transfer measurements under the #1817
  conditions. LP, pricing and all application migration budgets still fail.
- #1818 CI and remaining acceptance evidence; this work is stacked after its
  draft PR and does not make those gates complete.
