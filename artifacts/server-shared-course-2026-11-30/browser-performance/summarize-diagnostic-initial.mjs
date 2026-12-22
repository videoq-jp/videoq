import { readFile, writeFile } from 'node:fs/promises';
const directory = new URL('./', import.meta.url);
const rows = [];
for (const label of ['baseline', 'candidate']) for (const repetition of [1, 2, 3]) {
  const data = JSON.parse(await readFile(new URL(`neutralized-${label}-${repetition}-before-action.json`, directory), 'utf8'));
  if (!data.probe.neutralizeVsc || data.probe.errors.length || data.observerCloneScript) throw new Error('Invalid diagnostic initial trial');
  const js = data.resources.filter(r => new URL(r.name).pathname.endsWith('.js'));
  if (js.some(r => r.encodedBodySize !== r.decodedBodySize || r.responseStatus !== 200 || !r.transferSize)) throw new Error('Unexpected encoding/cache/status');
  const metrics = Object.fromEntries(data.metrics.map(m => [m.name, m.value]));
  if (!('ScriptDuration' in metrics)) throw new Error('Missing CPU metrics');
  rows.push({ label, repetition, jsEncodedBytes: js.reduce((sum, r) => sum + r.encodedBodySize, 0),
    jsTransferBytes: js.reduce((sum, r) => sum + r.transferSize, 0), jsRequests: js.length,
    documentPlusJsEncodedBytes: data.navigation[0].encodedBodySize + js.reduce((sum, r) => sum + r.encodedBodySize, 0),
    scriptMs: metrics.ScriptDuration * 1000, compileMs: metrics.V8CompileDuration * 1000,
    taskMs: metrics.TaskDuration * 1000, vscRemovals: data.probe.vsc.filter(v => v.action === 'removed').length });
}
const fields = Object.keys(rows[0]).filter(k => typeof rows[0][k] === 'number' && k !== 'repetition');
const summaries = Object.fromEntries(['baseline', 'candidate'].map(label => [label, Object.fromEntries(fields.map(field => {
  const values = rows.filter(r => r.label === label).map(r => r[field]).sort((a,b) => a-b);
  return [field, { min: values[0], median: values[1], max: values[2] }];
}))]));
const output = { comparisonAccepted: false, scope: 'DOM-removal diagnostic initial-only control; extensions still running; not a general performance acceptance baseline',
  readiness: 'Enabled composer with own property starting __reactFiber; timeout 60000ms; then two requestAnimationFrame waits per capture. React internal property, not a public hydration or whole-page readiness contract.',
  exclusions: ['LCP contaminated by Ego extension cursor', 'Operation comparison incomplete: candidate1 fill hidden/inert timeout; no retries or fabricated answer rows', 'Original matched production cohort retained and rejected on hydration error418'],
  conditions: 'Same production builds, identity encoding, target cache disabled, viewport1440x1000@1, CPU4x, network150ms/200000Bps/93750Bps; no Flight clone observer; vsc-controller removed in both builds by MutationObserver', rows, summaries };
await writeFile(new URL('diagnostic-initial-summary.json', directory), JSON.stringify(output, null, 2) + '\n');
console.log(JSON.stringify(summaries, null, 2));
