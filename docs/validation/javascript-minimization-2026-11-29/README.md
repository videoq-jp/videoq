> Historical measurements of the revisions recorded here. Removed runtime commands require that historical source; they are not current verification instructions.

# JavaScript migration baseline

Related: #1817, #1816. Historical architecture and reproduction commands: [the archived decision](../browser-javascript-decision-2026-11-29.md). Current architecture: [browser-javascript.md](../../architecture/browser-javascript.md).

The fixture matrix contains **54 samples and 78 verified interactions**, using production browser assets and a local, deterministic synthetic API. Nine scenarios each have three cold/warm pairs. Warm visits are explicitly primed. No real accounts, AI inference, billing or storage services are called.

- `fixture-baseline-summary.json`: readable navigation and operation medians.
- `browser-*-fixture-baseline.json.gz`: full JSON records (gzip); decompress with `gzip -dc FILE` or Node's `gunzipSync`.
- `build-baseline.json`: original build graph accounting.
- `build-measured-baseline.json`: build graph with opt-in root commit instrumentation.
- `rsc-node-compatibility.json`: pinned React Router/Vite RSC production build and browser counter verification; does not establish Workers compatibility.
- `browser-landing-baseline.json`, `browser-guides-baseline.json`: earlier API-disconnected smoke samples. Use the fixture matrix for paired comparisons.

Measured medians in the fixture environment:

| Initial navigation | Cold JS encoded body | Warm JS transfer | Cold script duration | Warm script duration |
| --- | ---: | ---: | ---: | ---: |
| Landing | 395,865 B | 0 B | 366 ms | 355 ms |
| Dashboard | 396,906 B | 0 B | 311 ms | 304 ms |
| Shared course | 550,829 B | 0 B | 358 ms | 250 ms |

JS encoded body excludes response headers; `transferSize` in raw/summary data includes the browser's observed transfer accounting. The initial navigation does not count later worker code or reloads: e.g. cold upload journeys serve 572,277 B of JS including the compression worker, while shared journeys include a deliberate reload and therefore transfer the initial code twice. Source hashes and revision/dirty flags are retained to identify the actual build under test.

These are lab results in an existing Ego profile. Wappalyzer UserTiming entries were observed; script time may include extension work. CPU slowdown was configured at 4× with a 390×844 viewport and 150 ms/200,000 B/s down/93,750 B/s up network settings. The API is synthetic, and server process CPU includes overlapping requests. Resource Timing can omit cross-origin details without timing permission. Script/compile counters, root commit spans, observed LCP candidates and Event Timing are distinct metrics; they are not isolated parsing/worker CPU, full lazy-tree hydration, field LCP/INP, or real backend performance.

The upload test uses the existing 1.9 kB WebM and verifies actual browser compression plus upload completion. Larger media, cancellation/recovery under failure, real API behavior and dual-runtime deployment still need their respective migration acceptance checks. Nothing here claims #1816 or the RSC migration is complete.

Validation for this baseline implementation: five Node tests (graph/budget + fixture server), twenty real tRPC/SSE fixture contract tests, Web build, lint and typecheck; all fixture browser scenarios completed without observed unhandled errors or failed API endpoints. The strict `--target` migration budget remains intentionally unmet.
