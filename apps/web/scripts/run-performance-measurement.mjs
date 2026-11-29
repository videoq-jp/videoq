// Driver for ego-browser, using the TaskSpace already claimed for this goal.
import { spawnSync, execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const value = name => process.argv[process.argv.indexOf(name) + 1];
if (!process.argv.includes('--space') || !process.argv.includes('--scenario')) throw new Error('Usage: node scripts/run-performance-measurement.mjs --space ID --scenario all|landing|guide|pricing|dashboard|library|detail|admin|shared|upload [--repetitions 3]');
const web = resolve(import.meta.dirname, '..');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: web, encoding: 'utf8' }).trim();
const sourceDirty = execFileSync('git', ['status', '--porcelain'], { cwd: web, encoding: 'utf8' }).trim().length > 0;
const scenarioName = value('--scenario');
const label = process.argv.includes('--label') ? value('--label') : 'baseline';
if (!/^[a-z0-9-]+$/.test(label)) throw new Error('Invalid measurement label');
const scenarios = ['landing', 'guide', 'pricing', 'dashboard', 'library', 'detail', 'admin', 'shared', 'upload'];
if (!scenarios.includes(scenarioName) && scenarioName !== 'all') throw new Error('Unknown performance scenario');
if (!Number.isSafeInteger(Number(value('--space')))) throw new Error('Invalid TaskSpace ID');
const repetitions = process.argv.includes('--repetitions') ? Number(value('--repetitions')) : 3;
if (!Number.isSafeInteger(repetitions) || repetitions < 1 || repetitions > 10) throw new Error('Repetitions must be 1–10');
if (scenarioName === 'all') {
  for (const scenario of scenarios) {
    console.log(`Measuring ${scenario}`);
    const result = spawnSync(process.execPath, [process.argv[1], '--space', value('--space'), '--scenario', scenario, '--repetitions', String(repetitions), '--label', label], { stdio: 'inherit' });
    if (result.error || result.status !== 0) throw result.error ?? new Error(`${scenario} failed`);
  }
  process.exit(0);
}
const source = `
const task = await taskSpace(${JSON.stringify(Number(value('--space')))});
const page = task.page('p1');
const web = ${JSON.stringify(web)};
const { measureJavascript } = await import(web + '/scripts/browser-javascript-measurement.mjs');
const { performanceScenario } = await import(web + '/scripts/performance-scenarios.mjs');
const fs = await import('node:fs/promises');
const { createHash } = await import('node:crypto');
const { gzipSync } = await import('node:zlib');
const report = await measureJavascript(page, performanceScenario(${JSON.stringify(scenarioName)}, { web, repetitions: ${repetitions} }));
report.source = { revision: ${JSON.stringify(revision)}, dirty: ${sourceDirty},
  artifactHtmlSha256: createHash('sha256').update(await fs.readFile(web + '/dist/index.html')).digest('hex'),
  fixtureSourceSha256: createHash('sha256').update(await fs.readFile(web + '/scripts/performance-fixtures.mjs')).digest('hex'),
  data: 'Synthetic fixed user/course/video/API, never real account credentials or AI. Server CPU is fixture process usage, not production API CPU. Upload uses the 1.9kB Storybook WebM, so not representative of long videos.',
};
const output = web + '/../../docs/validation/javascript-minimization-2026-11-29/browser-' + ${JSON.stringify(scenarioName)} + '-fixture-' + ${JSON.stringify(label)} + '.json.gz';
await fs.writeFile(output, gzipSync(JSON.stringify(report, null, 2) + '\\n', { level: 9 }));
console.log({ output, runs: report.runs.length, operations: report.runs.reduce((n,r)=>n+r.operations.length,0), errors: report.runs.flatMap(r=>r.observers.errors).filter(Boolean) });
`;
const result = spawnSync('ego-browser', ['nodejs', '-e', source], { stdio: 'inherit' });
if (result.error || result.status !== 0) throw result.error ?? new Error(`Ego measurement failed (${result.status})`);
