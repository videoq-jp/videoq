# RSC runtime integration: 2026-11-29

Work in progress for #1818. This record does not establish completion of the
runtime migration or the browser JavaScript reduction goal.

## Implemented

- A React Router 8.5.3 / React 19.3.1 renderer built by Vite's RSC plugin.
  The same `build/rsc/server/index.js` runs in Node and workerd. Production React
  is selected during the build, including when Wrangler runs a local preview.
- Node HTTP adapter with streamed files/responses, explicit API origin and
  release configuration, health endpoint, private renderer output, and public
  client assets. Missing chunks and server maps do not use the HTML fallback.
- Cloudflare entry with API Service Binding, version metadata, existing public
  redirects/media/events, and static public page handling. Server maps remain
  outside the public assets directory.
- Request-local authentication, locale, tRPC client and session memoization via
  AsyncLocalStorage. API credentials are forwarded only to the configured API
  origin/path. Session JSON is bounded to 64 KiB and reduced before use.
- Nonce-protected streamed HTML and private, non-cacheable HTML/Flight responses.

The existing application is currently a transitional Client leaf. Its SSR
representation is a loading message; the authenticated display/data boundaries
are the separate work in #1820. This stage does not claim reduced application
JavaScript or complete server-rendered application content.

## Observed checks

- RSC production build and web type checks succeeded before adapter integration.
- After adapter integration, web type checks and ESLint succeeded.
- The integrated web production build succeeded. Existing Vite type identities
  differ between the app and hoisted plugins; the RSC config normalizes plugin
  types individually, following the existing Vite configuration.
- All 133 unit test files / 1,584 tests passed after the router upgrade.
- Demo composition type checking passed after pointing its Router types to the
  web app's actual v8 export. The existing bundler already prefers web dependencies.
- The existing static Worker suite passed 19 tests; its two opt-in browser cases
  were skipped in that run. The separate Ego checks above cover the RSC login
  interactions, not those skipped static hydration/CSP scenarios.
- Nine request-scope tests passed: concurrent credential/locale isolation,
  per-request memoization, minimal session data, 401/403/upstream failure,
  expired sessions, transport failure, invalid JSON and oversized response rejection.
- Twenty Node HTTP/security/bootstrap contract tests passed: Japanese/English HTML, nonce coverage on
  every script, Flight MIME/cache policy, unauthenticated redirect with return
  URL, HEAD, missing chunks/maps/API isolation, and rejected mutation methods.
  Additional cases cover parallel admin/member requests in different languages,
  expired/unavailable authentication, revoked shares in HTML and Flight, private
  root selection only for a session cookie, static public documents independent
  of the API, stale/current route manifests, and storage origin CSP validation.
- Four workerd integration tests passed with an actual local API Service Binding
  (not a public HTTP fallback). They cover admin/member authorization, language,
  expiration, unavailable API, revoked shares, private cache headers and HTML
  script nonce coverage and release health. The fixture Worker is synthetic and
  never deployed. The latest test also executes the emitted recovery factory
  without server globals, catching bundler-introduced helper dependencies.
- Ego against the Service Binding fixture: an admin session displayed the user
  table; the Library link issued `/en/videos.rsc` and displayed the fixture video.
  Replacing the fixture session with a member and navigating to Admin displayed
  `Access denied` and removed the table. A nonce-less injected script did not
  execute; the browser emitted `script-src-elem` securitypolicyviolation.
  The initial CDP new-document error instrumentation did not persist, so these
  observations do not establish absence of all browser errors during navigation.
- Focused Helm tests passed (13); installer tests passed (16). An earlier command
  accidentally launched the entire API suite during the container build; D1 and
  scaffold timeouts occurred and that run was stopped. It is not a passing API
  suite and is not used as acceptance evidence.
- Ego browser against local Node port 4283 and workerd port 4284: English login
  hydrated; password visibility toggle changed the input type; the registration
  link navigated to `/en/signup` and displayed its email/password form.
- Local workerd HTTP requests returned HTML 200 with nonce CSP and Flight 200
  with `text/x-component`. These checks use local runtimes, not deployed Workers.
- Production Wrangler dry run succeeded: `rsc.js` and its private source map,
  280 static files, gzip Worker size approximately 1,217 KiB. The local Wrangler
  startup profile recorded a 54.7 ms window / 48.7 ms active sampled CPU time.
  This is one local profile, not Cloudflare production startup/CPU evidence.
- Deployment configuration now retains production-only Service Bindings and
  version metadata, chooses the actual emitted `rsc.js`, and retains source-map
  upload configuration. Terraform artifact translation covers these bindings
  using provider 5.29.0's documented schema. Twenty-three release/configuration
  tests passed, including the expected deployed version and HTML/Flight smoke
  gate. No live Terraform or deployment operation was run.

## On-premises runtime

The image retains nginx for public documents/assets and adds a supervised Node
renderer on loopback port 3000. Dynamic responses pass through nginx without a
second CSP that would invalidate the nonce. Static and dynamic policies accept
the same validated operator storage origins. Compose, the single-server
installer and Helm supply the internal API origin. Helm and Docker health checks
use the renderer health endpoint. The image uses SIGTERM to stop both processes.

Real Docker builds and the on-premises artifact check passed. Shared deployment
aliases keep SaaS-only page chunks out of both build entries. The final image
passed nginx/static/RSC, HEAD, 304, 404, storage-origin, unavailable-API, health and
clean-stop checks. Terminating either Node or nginx stopped the image with a
failure exit code. Invalid CSP origin settings failed startup.

Ego against the image behind a loopback test gateway: the on-premises login
omitted SaaS signup/Google controls; its password visibility button worked.
An admin fixture displayed the user table; Library navigation requested
`/en/videos.rsc` and displayed the fixture video. An injected nonce-less script
did not execute and emitted `script-src-elem`. The gateway/API were synthetic;
this is not an installation against real customer data.

## Version skew and recovery

Two separately loaded Node renderers served synthetic client builds `4c96b6b9`
and `c779bd9d`. Ego verified A→B navigation and B→A rollback reloaded the document
and activated the corresponding client. A hard reload receiving A HTML but B
assets got a 404 for A's entry and recovered to B. Persisting that mismatch
stopped automatic reloads at two attempts and displayed an accessible manual
retry; repairing the release and using that button restored the login form.
Raw results are in [the release evidence directory](rsc-runtime-2026-11-29/).

This strategy recovers from missing assets; it does not guarantee every asset
request returns 200 during deployment propagation. The framework handles stale
RSC/manifest versions. The nonce-authorized bootstrap handles missing entry and
Vite preload errors with a bounded reload/manual fallback. Recovery uses raw
browser JavaScript so Wrangler's server helper injection cannot break it.
After changing serialization to raw source, its six behavior tests and actual
workerd emitted-factory check passed. Fresh browser checks also passed on both
workerd and the Node container: password visibility controls worked on both,
RSC signup navigation worked on workerd, and the on-premises login correctly
omitted SaaS signup. See [bootstrap evidence](rsc-runtime-2026-11-29/final-bootstrap.json).

## Cancellation scope

Node HTTP disconnects cancelled the renderer's API request in the real adapter
test. Workerd also stopped the real RSC/API wait when a Request was explicitly
aborted, while the caller's HTTP connection stayed open. The transport passes
its composed signal explicitly to the API Service Binding. The compatibility
date enables incoming request signals; forwarding is also enabled explicitly
([Cloudflare compatibility flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/)).

One additional workerd test is an expected-failure TODO: local HTTP/1 disconnect
before response headers does not trigger the API abort signal. The same behavior
was reproduced in a standalone Worker without RSC, including direct workerd
sockets. A 500 ms standalone handler still completed after the client disconnected.
This is not counted as a passing cancellation check or proof of Cloudflare edge
behavior. The current frontend API wait remains bounded to 15 seconds. Resolve
or verify this transport limitation before claiming complete disconnect coverage.

## Still required

- Complete authenticated dashboard/account/share browser flows beyond the admin
  and library cases above.
- Revisit the known local HTTP/1 cancellation TODO and verify Cloudflare edge
  behavior when the release can be exercised there.
- Run CI for the concrete PR and retain the existing JS budget guard. All
  baseline guards pass, but all strict migration targets still fail: this stage
  does not establish the requested browser JavaScript reduction.

The complete prebuilt/upload-only deployment dry run passed with the web
workspace's pinned Wrangler and the separately locked deployment CLI. Registry
signatures/attestations for that CLI were checked. CD now records the applied
Terraform Worker version ID and checks that exact ID, private HTML/Flight and
nonce coverage after deployment. The health gate also passed against a local
workerd release. This is not evidence of a production deployment.

## Coverage gate follow-up

The CI patch gate identified six uncovered changed lines, limited to the server
URL helpers and localized navigation calls. Added URL identity cases for exact,
encoded and malformed locale prefixes, Flight paths, roots and preserved resource
encoding, plus localized path/options and history navigation through a
promise-returning router. An encoded locale previously selected the correct
language but remained in the server route path; the helper now removes only that
locale segment and leaves encoded course IDs/slashes untouched.

The base-PR coverage run passed **135 files / 1,605 tests**, with 100% line
coverage for `src/server/runtime.ts`; both changed navigation calls were executed.
Overall measured line coverage was 94.95%. Typecheck and changed-file lint passed.
This fixes the measured gap without relaxing the coverage gate. GitHub's updated
patch result remains authoritative after the follow-up commit runs in CI.
