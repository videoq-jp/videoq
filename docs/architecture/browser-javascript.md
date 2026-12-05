# Browser JavaScript architecture (issues #1816–#1822)

Date: 2026-11-29. Status: historical proposal; superseded for production delivery.

## Current delivery decision (2026-12-05 correction)

Production uses the SPA application shell. Commit `0b735aa4f43b521545ab073e80fa304651c4aed2` restored SPA delivery and normal release infrastructure on 2026-12-03. The user reaffirmed that RSC is not being adopted. Cloudflare Worker serves `/app-shell`; on-prem nginx falls back to `/app-shell.html`. RSC source retained in the repository is not evidence of production adoption.

PR #1913 targets the SPA UI and shared presentation components. It must not introduce an RSC renderer, route changes or deployment dependency. The RSC design and measurements below are historical; they are not release gates for this work. SPA behavior, security, DADS requirements and manual accessibility checks still require verification.

## Decision

Optimize download, parse, evaluation and hydration work on the user's device. Migration cost is not a constraint. A small delayed bundle is not equivalent to removing that bundle from the browser. Do not mark this migration complete merely because RSC renders a page.

Use two rendering entries with a shared design system and domain/API contracts:

1. **Public documents**: build static HTML/CSS with React as a build-time authoring tool, without a React browser root. Ordinary links/forms provide navigation. Small native modules handle only required analytics, language selection and media controls. No global auth, router, i18n or Query provider. Content is built separately per locale. Dynamic prices are fetched/rendered on the server, with an explicit refresh/failure policy.
2. **Dynamic application**: React Router RSC Framework Mode on Vite. Server route components perform request-scoped authentication, initial API reads and noninteractive rendering. Client modules own only actual interactions. Avoid a client root that imports the entire current App tree. Router-driven navigation is used inside the application; crossing into public documents uses normal document navigation.

Static public documents deliberately do not use the RSC router's hydration/bootstrap. An RSC app, even with a tiny interactive component, still has a React/RSC/router runtime cost. In the isolated Node probe the generated client React and router chunks alone are approximately 113 kB gzip (Vite build estimate). Loading that runtime for a guide or legal document would violate the objective.

Cloudflare serves static assets and delegates dynamic documents/Flight requests to the RSC renderer. On-premises nginx serves static assets and proxies dynamic routes to a Node renderer. Do not require a renderer for static guide/legal delivery. Keep existing Japanese/English paths and API contracts. `/` currently has both landing/dashboard behavior: preserve it at the request boundary (anonymous gets the static page; validate a presented session before selecting the dashboard). Do not inject an authentication SDK into every public document to recover this behavior.

### Options considered

| Option | Browser cost and relevant tradeoff | Decision |
| --- | --- | --- |
| Current SPA with lazy loading | Global providers/router still execute, public HTML still hydrates; display code remains downloadable | Does not satisfy end state |
| One RSC framework for every page | Removes Server Component code but retains browser runtime for documents that need no React interactions | Use only for dynamic application |
| Static public documents + React Router RSC app | Allows no hydration for documents and server-owned dynamic presentation; both Node and Workers need validation | Selected |
| Static public documents + Next.js App Router app | Similar boundary model possible; Cloudflare's current recommended vinext path is beta and requires its own compatibility validation | No required capability here justifies a second Next API surface |
| Bespoke RSC protocol/router | Can customize bytes, but owns protocol/security/cache integration that a maintained framework supplies | Not selected |

This choice is based on the required execution boundary, not on preserving the current router to save migration effort. Reopen the framework choice if the Worker/CSP acceptance in #1818 fails; do not weaken public-page requirements to accommodate it.

## Boundary and ownership

| Surface | Server/build responsibility | Browser responsibility |
| --- | --- | --- |
| Landing, guides, legal | All prose, headings, links, selected locale, SEO | Small analytics module; explicit audience/menu/media controls only |
| Pricing | Fetch plans, formatting, freshness and error rendering | Purchase/sign-in initiation only |
| Shared course | Resolve slug, enforce access/expiry, initial metadata and descriptions | Player, selected video, chat, panel state |
| Dashboard, library | Session, counts, initial list, URL search/pagination | Focus/input, optional incremental results and deliberate optimistic interactions |
| Video/course detail | Permission checks, metadata, learning material | Playback/seek, editing, D&D and persistence feedback |
| Settings/admin | Authorization, initial account/settings/list data | Forms and actions; static SVG summaries where sufficient |
| Chat | Stored answers and Markdown/TeX parsing/formatting, structured citation data | Transport, cancel/recover, scroll, citation seek/expand, feedback |
| Upload | Admission, validation, multipart coordination and server conversion | File selection, direct upload, progress/cancel/retry; load only on use |

Server Components cannot consume client context. Pass only serializable display/operation data across the boundary; never pass an API client, arbitrary callback or session token. Client providers can wrap server-rendered children but must not import the server content tree. Keep shared UI server-compatible; isolate context/browser-dependent wrappers.

### Authentication, data and updates

- Use the existing API as the authoritative authorization/business boundary. The frontend renderer uses an absolute, configured server-only API transport; it forwards only the incoming request's needed credentials and explicit locale, with bounded cancellation/timeouts. A browser's `credentials: include` does not propagate cookies from a server fetch.
- Initially retain tRPC mutations and SSE; Server Functions are not mandatory. Do not duplicate ownership/membership/admin checks through frontend DB access.
- Session, locale, server fetch deduplication and QueryClient are request-scoped. `src/lib/queryClient.ts` and the mutable singleton i18n configuration must not become shared server request state.
- Server owns initial read-only presentation. TanStack Query is retained only for client refresh, polling, optimistic updates or dependent interaction. Where a query is hydrated, one owner defines the query key and stale time; avoid an immediate duplicate fetch.
- After mutation, invalidate affected client queries and revalidate affected server routes/data. Maintain an explicit mapping (course metadata/membership/order, video status, feedback, account profile). Never leave a server count and a refreshed client list displaying different revisions indefinitely.
- Public editorial HTML is build/version cached. Price data has a bounded freshness policy and a visible unavailable state, never a silently stale hard-coded offer. User/session data is private and not shared-cacheable. Shared course data is access-controlled on every request; revoked links must not survive a shared HTML/Flight cache. Cache keys distinguish HTML, RSC payload, locale and authorization scope.
- Preserve server input validation, safe error output, output sanitization and data minimization. New RSC deserialization endpoints join dependency/security monitoring even when Server Functions are unused.

## Runtime acceptance and version policy

An isolated Node production probe has verified these exact versions can build and hydrate a Client counter inside an async Server route:

| Package | Version |
| --- | --- |
| react / react-dom / react-server-dom-webpack | 19.3.1 (matching versions) |
| react-router / @react-router/dev / @react-router/serve | 7.18.5 |
| @vitejs/plugin-rsc | 0.5.39 |
| vite | 8.3.8 |

Registry peer constraints for `@react-router/dev@7.18.5` include Vite 8, `@vitejs/plugin-rsc ~0.5.21`, and `react-server-dom-webpack ^19.2.3`; the probe resolved the exact versions above. This is Node evidence, not proof of Workers integration or full application compatibility. Build warnings about directive preservation were emitted; actual Server output and the counter click were checked. Probe: `node apps/web/scripts/rsc-compatibility-probe.mjs`.

For Workers integration, registry metadata for `@cloudflare/vite-plugin@1.70.2` requires Vite `^6.1 || ^7 || ^8` and Wrangler `^4.168.0`. The baseline lockfile had an older Wrangler. That adapter pairing was considered; the integration below instead calls the prebuilt renderer's Fetch handler from the Worker.

The #1818 integration now uses React Router / `@react-router/dev` **8.5.3**,
React / React DOM / RSC **19.3.1**, Vite **8.3.8**, plugin-rsc **0.5.39**, and
Wrangler **4.169.1**. Version 8 supplies nonce support in the maintained RSC/SSR
request handler. The same prebuilt renderer executes under Node and workerd;
Workers does not require a second Vite platform plugin for this arrangement.
There is no `react-router-dom@8.5.3`; application and demo imports use
`react-router`. The current client leaf is transitional and must be replaced
with the display/interaction boundaries described above. Runtime verification
and remaining gates are recorded in [the integration report](../validation/rsc-runtime-2026-11-29.md).

Pin React/RSC/router/plugin versions in the application lockfile as one validated set. Do not follow canary automatically. Update security patches promptly, rerun dual-runtime, CSP, navigation, cache-isolation and version-skew checks. React Router RSC remains experimental; even minor/patch updates require release-note review and measured bundle comparison.

## Budgets and evidence

The machine-readable `apps/web/javascript-budgets.json` distinguishes:

- `regressionLimitGzipBytes`: current baseline plus 5%, rounded to 1 kB, a temporary no-growth guard.
- `targetGzipBytes` and `targetForbiddenModules`: migration exit conditions. These are intentionally not yet satisfied. Public static pages prohibit React, auth SDK, Query, charts, video conversion and math dependencies. Application initial bundles prohibit charts and conversion libraries; interaction-specific loading is measured separately.

Initial target individual-gzip totals: landing/pricing 20 kB, guides 10 kB, legal 5 kB, shared course/dashboard/library/admin 150 kB, video detail 180 kB. These are initial navigation bounds, not permission to eagerly load that many bytes. Static documents should need zero JS for reading/navigation. All required interaction dependencies count in separate before/after operation measurements; reducing initial bytes by moving everything behind a click is insufficient.

`npm run check:javascript --workspace @videoq/web` checks current ceilings. `npm run check:javascript --workspace @videoq/web -- --target` is the migration exit gate and currently fails. Tighten each regression ceiling and promote its forbidden dependencies when the corresponding route migrates. Do not raise targets to make a regression pass without an explicit architectural change and evidence.

The build graph is written to `apps/web/node_modules/.cache/videoq-javascript-graph.json`, outside published assets. The checker follows transitive static imports, including cycles/shared chunks once; adds the named route module when selected; accounts for executable inline script bodies; fails on missing route modules/untracked external script URLs. It does not execute nested dynamic imports, follow a browser interaction, or count API/RSC response bytes. It is a deterministic static guard, not a browser performance result.

### Root cause of chart preload

The current Vite `manualChunks` groups Recharts as `vendor-charts`. The actual emitted chunk also contains `react/cjs/react.production.js`, React's entry, and React DOM's common entry. Those shared dependencies are imported by the app and other vendor chunks, making the chart chunk part of the initial static dependency graph. The generated HTML therefore modulepreloads it. This is confirmed both by `chunk.modules` and browser Resource Timing, not inferred merely from the filename.

Baseline build accounting: landing 395,661 gzip bytes, guide article 408,968, shared course route static closure 550,618. Named-route closure is a lower bound on a real client navigation because further lazy components may load. See the versioned JSON evidence directory. At that baseline the target gate was red for every route. The later public-document implementation now passes the public route budgets; application targets remain open.

## Browser measurement protocol

Use the installed ego-browser skill for local browser work. Serve a production build, record the exact revision, data/API state, browser version, viewport, CPU/network profile and compression. The reusable helper `scripts/browser-javascript-measurement.mjs` accepts a managed Ego Page and an explicit local URL. It does not clear shared profile state, create browsers or call production analytics.

Example (substitute an absolute workspace path and the TaskSpace ID created for the current goal):

```js
const task = await taskSpace(199);
const page = task.page('p1');
const { measureJavascript } = await import('/absolute/workspace/apps/web/scripts/browser-javascript-measurement.mjs');
const report = await measureJavascript(page, { baseUrl: 'http://127.0.0.1:4174', path: '/guides', repetitions: 3 });
// Save report with node:fs/promises to an absolute evidence path.
```

Defaults: 390×844, 4× CPU slowdown, 150 ms configured latency, 200,000 B/s download, 93,750 B/s upload, three cold/warm pairs. Cold disables cache rather than clearing the user's browser cache; warm permits cache and may still transfer resources depending on headers/cache population. Raw Resource Timing is authoritative; don't count encoded sizes of memory-cached resources as transferred bytes.

Collect document/RSC/API/asset requests, transfer/encoded/decoded sizes, paint/LCP candidates, long tasks, Event Timing, ScriptDuration and compile counters. Capture interaction runs (menu, language, filtering, navigation, playback/seek, send/cancel/recover, upload) with the same data and network conditions. Measure parse/evaluate with a trace when attributing work to a library. CDP aggregate script counters do not isolate hydration. Add explicit hydration marks to the replacement entries. Field INP and server CPU cannot be inferred from navigation Resource Timing: use representative interactions and server request telemetry separately.

The original landing/guide smoke files used an API-disconnected preview and remain historical evidence only. The fixture baseline now covers nine scenarios, each with three cold/warm pairs (54 samples, 78 verified interactions): landing navigation, guide article navigation, pricing interval selection, dashboard-to-library navigation, library filters/detail navigation, transcript/seek, administrator search, streamed Markdown/math/citation/feedback/history restoration, and real browser compression/upload of the tiny Storybook video to a synthetic local storage endpoint. The fixture outputs are validated against the real tRPC/SSE contracts. Unknown fixture APIs fail instead of supplying empty success responses.

See `docs/validation/javascript-minimization-2026-11-29/fixture-baseline-summary.json` and the per-scenario `.json.gz` archives. Every archive retains browser version, resource timings, initial root commit markers, long tasks, Event Timing, CDP counters, operation deltas, API request/status logs, asset/fixture source hashes and the source revision/dirty status. `build-measured-baseline.json` accounts for the small opt-in entry instrumentation; the original `build-baseline.json` predates it.

For the historical SPA fixture matrix, use the matching pre-public-migration source, then start the two loopback-only servers in separate terminals. The current public documents require the newer procedure below; the old landing/menu and pricing/button selectors do not describe their native UI:

```bash
npm run preview:performance --workspace @videoq/web
npm run preview:performance --workspace @videoq/web -- --authenticated
```

After creating/claiming a TaskSpace through ego-browser, use its actual ID:

```bash
npm run measure:performance --workspace @videoq/web -- --space 200 --scenario all
node apps/web/scripts/summarize-performance.mjs
```

The driver uses a managed Page, never selects a browser profile or clears its cookies/cache. It primes HTTP cache before warm navigation. For repeatable initial chat state it resets only known synthetic selections for the fixture origin/identities; it leaves real user state alone. During a measured recovery operation that reset script is removed, allowing the stored selection to be restored. Synthetic upload state is reset between samples. To keep migration results separate from the baseline, pass `--label after` to both the driver and summarizer. Finish the TaskSpace separately after observing the result, following ego-browser's guide.

The initial commit marker is an opt-in `measurement=test` measurement in `main.tsx`/`MeasuredRoot.tsx`. It records React root hydration or mounting; it does not claim all lazy routes/data have settled. Scenarios wait for their relevant content/action result and two animation frames. Same-document operation deltas include script/compile/task/layout counters; a full document reload is marked separately rather than subtracting unrelated counters. Unknown/failed fixture endpoints and browser errors prevent successful suite acceptance.

Measurement limits remain explicit: this is a synthetic API/data workload, not real inference, authorization or storage service performance. The 1.9 kB WebM confirms the compression/upload code path and worker download, not long-video throughput or worker CPU. Configured CPU throttling targets the measured renderer; worker execution needs separate profiling in #1822. Navigation Event Timing is not field INP. V8 compilation counters are not isolated parser time. The Ego default profile was used without altering extensions; foreign UserTiming entries named Wappalyzer were observed, so timings may include extension work. Preserve the same environment for paired comparisons and do not report these as clean-profile or production CWV. All-route delivery and real service/dual-runtime acceptance remain #1816's exit gate.

## Public-document comparison follow-up

The public migration has a separate matched-control driver:
`prepare-public-performance-control.mjs`, `public-performance-server.mjs`,
`measure-public-performance.mjs` and `summarize-public-performance.mjs`.
The preparation script pins #1818's source and verifies the same dependency lock;
its page-commit instrumentation waits for real lazy hydration/data readiness.
Native pricing uses the actual Node HTTP renderer with that same synthetic API.
Document transitions wait for load so following CSS/JS is not lost from accounting.
No shared browser profile data is cleared.

[The public comparison report](../validation/static-public-2026-11-29/performance.md)
contains reproducible commands, 48 complete samples / 60 operations, and the
22-case Japanese/English script-disabled display matrix. Cold initial JS fell
about 99.5%, while observed total transfer fell about 63–72%. Those reductions do
not establish equal CPU reductions or production CWV. The report identifies
remaining interval-navigation/API cost and duplicate LP CSS that must be fixed
before closing #1819. The dynamic application scenarios must be adapted to their
actual Server/Client flows as #1820–#1822 proceed, rather than measuring the old
SPA entry as though it were the migrated application.

## References

- [React Server Components](https://ja.react.dev/reference/rsc/server-components)
- [Client module boundary and serialization](https://ja.react.dev/reference/rsc/use-client)
- [React Router RSC integration and CSP](https://reactrouter.com/how-to/react-server-components)
- [Vite RSC plugin](https://github.com/vitejs/vite-plugin-react/tree/main/packages/plugin-rsc)
- [Cloudflare React Router](https://developers.cloudflare.com/workers/framework-guides/web-apps/react-router/)
- [Cloudflare Next.js/vinext deployment](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/)
- [TanStack Query server rendering](https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr)
- [tRPC RSC](https://trpc.io/docs/client/tanstack-react-query/server-components)
