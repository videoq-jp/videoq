> Historical evidence: this report describes the retired server-component experiment at the revisions recorded below. It is not a current setup, test, deployment or acceptance procedure. See [the SPA architecture](../architecture/browser-javascript.md) and [the removal report](rsc-removal-2026-12-05.md).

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

- The AMD64 startup/packaging blocker is resolved at the source revision
  documented in the native CI section below. Synchronize the branch with
  current main dependencies and revalidate the resulting source.
- Revisit the known local HTTP/1 cancellation TODO and verify Cloudflare edge
  behavior when the release can be exercised there.
- The concrete foundation revision now passed normal CI. Retain the existing
  JS budget guard: this foundation still leaves the transitional Client leaf
  and does not meet the final per-route migration targets. This stage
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

## Account, home and shared-course browser follow-up

The additional Ego checks found and corrected three concrete problems:

- An expired session object returned by the synthetic session endpoint remained
  signed in on the browser while the server rejected it. On-prem login then
  redirected to settings, which redirected back to login repeatedly. The common
  browser session hook now rejects expired, invalid or missing expiry values as
  well as 401/403. The updated on-prem application stayed on the login document
  and its password visibility control worked with the same expired fixture.
- The wildcard-only route configuration rendered just the shared layout at `/`.
  An explicit index route now renders the home application. HTTP checks require
  its actual loading representation, rather than only a 200/private header.
- React Router uses `/_.rsc` for directory
  documents, including `/en/_.rsc`. The URL adapter had retained the underscore
  and rejected this as an unknown page. Normalization now matches the installed
  Router's `matchRSCServerRequest` path normalization and preserves encoded resource identifiers.
  Both Node and workerd HTTP suites exercise these paths. Normalization also
  removes trailing directory separators before authorization/share guards and
  keeps the actual document path in an expired session’s login return URL.
  The tests require a revoked directory Flight request to remain 404 and an
  expired private directory request to carry the correct Flight redirect.

[Browser observations](rsc-runtime-2026-11-29/account-share-browser.json)
include: English dashboard → settings via Flight without a document reload;
username edit/cancel; visible account email and empty connected-app/key states;
Japanese home → settings in nginx/Node; anonymous public course → Q&A; revoked
share 404; anonymous settings → login with the return URL; and expired-session
login remaining stable. Local workerd also exercised the returning-English-user
redirect from `/` to `/en/` and recorded `/en/_.rsc` returning 200 before settings
navigation. The fixture now models the preceding API route in production and
uses the same local Service Binding for browser and renderer API requests.
Missing settings fixture procedures were added; their earlier errors were not
production API failures. No account update was submitted and no live video/AI
provider was validated by these checks.

The Node follow-up used a derived ARM runtime image with freshly built on-prem
application assets/server bundles, not a newly completed AMD64 production image.
Its image/release identity and the earlier-image observations are distinguished
in the raw record. These checks do not explain the AMD64 lifecycle failure.

Validation after the fixes: complete SaaS and on-prem application builds passed;
frontend coverage **135 files / 1,615 tests** passed (94.88% lines); **21** Node
HTTP/security/bootstrap tests passed; local workerd **4 pass / 1 existing HTTP/1
disconnect TODO**, including root and directory Flight paths. Baseline JavaScript
regression budgets pass; strict migration targets remain separate work.

The previous CI failure had removed the web container without retaining its
state. CI now runs the existing image startup/header test immediately after
image build, and retains allowlisted web startup state/exit codes before lifecycle
cleanup. The diagnostics exclude environment, URLs, arbitrary logs and health
output; installer tests (17) passed. The actual AMD64 Dockerfile build and CI
startup acceptance are still pending, not marked successful by the ARM probe.

The published account observation file omits the fixed synthetic email address
and records `fixtureEmailObserved` for the exact-match checks instead. This
passes the existing public-content scanner without changing its allowlist.

## AMD64 startup failure resolved locally

The exact pre-fix production Dockerfile reproduced the unhealthy web image on
AMD64. Node exited immediately with `libatomic.so.1` missing and the unresolved
`__atomic_compare_exchange` symbol. The supervisor then stopped nginx and exited
with code 1. The ARM image did not exhibit this binary dependency, so the earlier
ARM probe could not rule out the CI failure.

The runtime now installs `libatomic` alongside `libstdc++` before copying Node,
and runs `node --version` during the image build to detect missing runtime
libraries early. A complete new AMD64 production build passed without skipping
the pinned OpenSSL package build/checks or other security steps. The actual
nginx/RSC/CSP/HEAD/304/404/API-failure tests passed for zero and two extra storage
origins; invalid storage origins were rejected; both normal stop and termination
after either child failed passed. With the single-server API/storage settings,
Docker's unmodified image health check became **healthy**, its recorded exit code
was **0**, and HTTP `/health` returned **200**.

[AMD64 image and health evidence](rsc-runtime-2026-11-29/amd64-startup.json) records
the immutable images, release, Dockerfile hash, Node version and original startup
errors. Execution used AMD64 emulation on the local ARM host; it is not a native
CI lifecycle run or a performance measurement. Updated CI and the broader
installer lifecycle acceptance remain required.

## Web runtime dependency packaging follow-up

Native AMD64 run 46272267633 attempt 2 passed the web startup/header/storage-CSP
step but subsequently failed the web-image vulnerability scan. The job is
terminal, not still running. Its findings identify the Go 1.23.12 binaries
under `drizzle-kit` and `@esbuild-kit/core-utils` in `/opt/videoq/node_modules`.

A clean production-only web installation reproduced the unwanted packages:
`drizzle-kit` is also an optional Better Auth peer, so omitting development
dependencies alone does not remove it. The runtime dependency stage now uses
a separate empty `/runtime` tree with both `--omit=dev` and `--omit=optional`,
and copies only that tree into the final image. Build assertions require the
two database tooling packages to be absent. The web renderer uses the remote
API; it does not run database migration tools. The build still installs its
normal full dependencies and creates both existing SPA and RSC artifacts.

The new AMD64 final image built successfully. Its real nginx/RSC smoke test
passed for zero and two storage origins, including security headers, health,
HEAD/304/404, upstream API failure, invalid CSP origin rejection, clean shutdown
and termination after either child fails. Syft cataloged 554 packages and found
neither database tooling package nor an embedded Go stdlib package. The image
size fell from 346,600,128 B to 126,817,598 B, measured with Docker image inspect;
this is not a network transfer or browser performance measurement.

No scanner exceptions or vulnerability policies were changed. The fresh strict Grype
scan passed with zero remaining HIGH/CRITICAL findings under the unchanged
web policy. Raw inventory and report hashes are recorded in
[packaging evidence](rsc-runtime-2026-11-29/web-runtime-packaging.json). The local image check used emulation on an ARM host; the exact foundation
revision subsequently passed native CI as recorded below.

## Native CI completed for the packaging fix

[CI run 46293664926](https://github.com/videoq-jp/videoq/actions/runs/46293664926)
completed successfully at immutable source
`ae1656e68eaf9d247e261baca08eb0743338f0b8`. Its
[lifecycle job](https://github.com/videoq-jp/videoq/actions/runs/46293664926/job/141443561769)
passed production image builds, web startup/security headers/storage CSP,
K3s backup/failed-update/uninstall, single-server restart/backup restore,
video/citation playback/registry update/migration failure recovery, all four
image scans and Kubernetes install/processing/restore/upgrade/rollback.
Frontend build/tests/coverage/Storybook, API and the final CI Success gate also
passed. Conditional GPU publication, Moodle and real CPU-model source-build
checks were skipped; this does not certify those optional paths.

The build artifact explicitly records `linux/amd64`. The native web image is
`sha256:a5f983393c2e1311cc3ada735438a0bcbd291663b647157d9882b49c41728a9e`,
and the scan inventory identifies the same image. It contains 554 packages
and no drizzle-kit, @esbuild-kit/core-utils or Go stdlib package. Under the
unchanged strict web policy, the report contains zero HIGH/CRITICAL findings
and seven MEDIUM findings. Raw build/inventory report hashes and job results
are recorded in [the native receipt](rsc-runtime-2026-11-29/native-ci-46293664926.json).

This resolves the earlier AMD64 runtime and optional-tool packaging blocker
for the tested source. It is not a production deployment or acceptance of
the downstream public/dashboard/library UI changes. The PR is currently
conflicting with newer main dependency manifests; the successful run does
not validate that future merge. The HTTP/1 cancellation TODO and wider
migration work remain open.
