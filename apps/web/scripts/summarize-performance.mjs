import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const directory = resolve(import.meta.dirname, '../../../docs/validation/javascript-minimization-2026-11-29');
const labelIndex = process.argv.indexOf('--label');
const label = labelIndex === -1 ? 'baseline' : process.argv[labelIndex + 1];
if (!/^[a-z0-9-]+$/.test(label)) throw new Error('Invalid measurement label');
const median = values => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2 : null;
};
const metric = (run, name) => run.metrics.find(metric => metric.name === name)?.value;
const js = resource => new URL(resource.name).pathname.endsWith('.js');
const sample = run => ({
  observedHtmlAndResourceTransferBytes: (run.navigation[0]?.transferSize ?? 0) + run.resources.reduce((sum, resource) => sum + resource.transferSize, 0),
  htmlEncodedBodyBytes: run.navigation[0]?.encodedBodySize ?? null,
  cssTransferBytes: run.resources.filter(resource => new URL(resource.name).pathname.endsWith('.css')).reduce((sum, resource) => sum + resource.transferSize, 0),
  javascriptTransferBytes: run.resources.filter(js).reduce((sum, resource) => sum + resource.transferSize, 0),
  javascriptEncodedBodyBytesTransferred: run.resources.filter(js).reduce((sum, resource) => sum + (resource.transferSize > 0 ? resource.encodedBodySize : 0), 0),
  scriptDurationMs: metric(run, 'ScriptDuration') === undefined ? null : metric(run, 'ScriptDuration') * 1000,
  v8CompileDurationMs: metric(run, 'V8CompileDuration') === undefined ? null : metric(run, 'V8CompileDuration') * 1000,
  fcpMs: run.paint.find(entry => entry.name === 'first-contentful-paint')?.startTime ?? null,
  observedLcpMs: run.observers.lcp.at(-1)?.startTime ?? null,
  initialReactRootCommitMs: run.measures.find(entry => entry.name.startsWith('videoq:root:'))?.duration ?? null,
  longTaskCount: run.observers.longTasks.length,
  apiRequestCountIncludingOperations: run.serverRequests.filter(entry => entry.path.startsWith('/api/')).length,
  initialBrowserApiRequestCount: run.resources.filter(resource => new URL(resource.name).pathname.startsWith('/api/')).length,
  serverJavascriptEncodedBytesIncludingOperations: run.serverRequests.filter(entry => entry.path.endsWith('.js')).reduce((sum, entry) => sum + entry.encodedResponseBodyBytes, 0),
});

export function summarize(report) {
  return ['cold', 'warm'].map(cache => {
    const runs = report.runs.filter(run => run.cache === cache);
    const samples = runs.map(sample);
    return { cache, samples: samples.length,
      medians: Object.fromEntries(Object.keys(samples[0] ?? {}).map(key => [key, median(samples.map(row => row[key]))])),
      operations: [...new Set(runs.flatMap(run => run.operations.map(operation => operation.name)))].map(name => {
        const operations = runs.flatMap(run => run.operations.filter(operation => operation.name === name));
        return { name, samples: operations.length, elapsedMedianMs: median(operations.map(operation => operation.elapsedMs)),
          sameDocumentScriptMedianMs: median(operations.map(operation => operation.metricDelta?.ScriptDuration === undefined ? null : operation.metricDelta.ScriptDuration * 1000)),
          observedEventMaxMedianMs: median(operations.map(operation => operation.after.observers.events.length ? Math.max(...operation.after.observers.events.map(event => event.duration)) : null)),
          transferredResourceBytesMedian: median(operations.map(operation => operation.after.resources.reduce((sum, resource) => sum + resource.transferSize, 0))),
        };
      }),
    };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
const scenarios = ['landing', 'guide', 'pricing', 'dashboard', 'library', 'detail', 'admin', 'shared', 'upload'];
const rows = [];
for (const name of scenarios) {
  const report = JSON.parse(gunzipSync(await readFile(resolve(directory, `browser-${name}-fixture-${label}.json.gz`))).toString());
  if (report.runs.length !== 6 || report.runs.some(run => !run.operations.length || run.observers.errors.filter(Boolean).length || run.operations.some(operation => operation.after.observers.errors.filter(Boolean).length))) {
    throw new Error(`${name}: incomplete six-sample baseline or browser errors`);
  }
  rows.push({ scenario: name, source: report.source, summaries: summarize(report) });
}
const summary = { schemaVersion: 1,
  scope: 'Synthetic local API; six samples per scenario. Medians of main-document Resource Timing and CDP counters; compilation is not pure parse time, root commit is not full lazy-route hydration, event durations are not field INP. Operation elapsed includes automation. Worker execution and real API CPU are not inferred.',
  rows,
};
await writeFile(resolve(directory, `fixture-${label}-summary.json`), JSON.stringify(summary, null, 2) + '\n');
console.table(rows.flatMap(row => row.summaries.map(summary => ({ scenario: row.scenario, cache: summary.cache,
  jsTransferBytes: summary.medians.javascriptTransferBytes, scriptMs: summary.medians.scriptDurationMs,
  rootCommitMs: summary.medians.initialReactRootCommitMs,
}))));

}
