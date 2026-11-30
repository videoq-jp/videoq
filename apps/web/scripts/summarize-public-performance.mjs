import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { summarize } from './summarize-performance.mjs';

const directory = resolve(import.meta.dirname, '../../../docs/validation/static-public-2026-11-29');
const median = values => { const sorted = values.filter(Number.isFinite).sort((a, b) => a - b); return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null; };
const resourceBytes = snapshot => snapshot.resources.reduce((sum, resource) => sum + resource.transferSize, 0);
const rows = [];
let operations = 0;
const locks = new Set();
const controls = new Set();
for (const scenario of ['landing', 'guide', 'legal', 'pricing']) {
  const versions = {};
  for (const variant of ['control', 'native']) {
    const report = JSON.parse(gunzipSync(await readFile(resolve(directory, `browser-${scenario}-${variant}.json.gz`))));
    locks.add(report.source.dependencyLockSha256);
    controls.add(report.source.controlRevision);
    operations += report.runs.reduce((sum, run) => sum + run.operations.length, 0);
    if (report.variant !== variant || report.scenario !== scenario || new Set(report.runs.map(run => `${run.repetition}/${run.cache}`)).size !== 6
      || ['cold', 'warm'].some(cache => report.runs.filter(run => run.cache === cache).length !== 3)
      || report.runs.some(run => run.operations.length !== (scenario === 'pricing' ? 2 : 1))
      || report.runs.length !== 6 || report.runs.some(run => run.observers.errors.filter(Boolean).length || run.operations.some(operation => operation.after.observers.errors.filter(Boolean).length))) throw new Error(`Incomplete or failed ${scenario}/${variant} samples`);
    if (scenario === 'pricing' && variant === 'native' && report.runs.some(run =>
      run.operations.some(operation => !operation.sameDocument)
      || run.serverRequests.filter(request => request.path === '/pricing').length !== 1
      || run.serverRequests.filter(request => request.path.startsWith('/api/')).length !== 2)) {
      throw new Error('Pricing interval selection must retain its document and initial API snapshot');
    }
    versions[variant] = { source: report.source, summaries: summarize(report).map(summary => {
      const runs = report.runs.filter(run => run.cache === summary.cache);
      return { ...summary, medians: { ...summary.medians,
        observedTtfbMs: median(runs.map(run => run.navigation[0].responseStart - run.navigation[0].requestStart)),
        observedJourneyTransferBytes: median(runs.map(run => (run.navigation[0]?.transferSize ?? 0) + resourceBytes(run)
          + run.operations.reduce((sum, operation) => sum + (operation.sameDocument ? 0 : operation.after.navigation[0]?.transferSize ?? 0) + resourceBytes(operation.after), 0))),
      } };
    }) };
  }
  for (const key of ['controlHtmlSha256', 'controlSourcePatchSha256', 'fixtureSourceSha256', 'pageReadinessInstrumentationSha256']) {
    if (versions.control.source[key] !== versions.native.source[key]) throw new Error(`Mismatched ${scenario} comparison input: ${key}`);
  }
  rows.push({ scenario, ...versions });
}
if (locks.size !== 1 || controls.size !== 1 || operations !== 60) throw new Error('Control/data matrix differs');
const result = { schemaVersion: 1, samples: 48, operations,
  scope: 'Same dependency lock and synthetic API; pre-public-migration source plus page-commit instrumentation versus current native documents. Three cold and explicitly primed warm visits per variant/page, 390x844, CPU 4x, 150ms latency and 200000 B/s down. ScriptDuration includes extension/instrumentation work; not isolated application CPU or field CWV. Transfer is browser-observed HTML/resources with cross-origin visibility limits. Native document navigation includes additional HTML/HTTP waits; operation wall time includes automation. API process CPU is not inferred.', rows };
await writeFile(resolve(directory, 'comparison-summary.json'), JSON.stringify(result, null, 2) + '\n');
console.table(rows.flatMap(row => ['cold', 'warm'].map(cache => {
  const before = row.control.summaries.find(s => s.cache === cache).medians;
  const after = row.native.summaries.find(s => s.cache === cache).medians;
  return { page: row.scenario, cache, beforeJs: before.javascriptEncodedBodyBytesTransferred, afterJs: after.javascriptEncodedBodyBytesTransferred,
    beforeScriptMs: before.scriptDurationMs, afterScriptMs: after.scriptDurationMs,
    beforeTransfer: before.observedHtmlAndResourceTransferBytes, afterTransfer: after.observedHtmlAndResourceTransferBytes,
    beforeTtfbMs: before.observedTtfbMs, afterTtfbMs: after.observedTtfbMs };
})));
