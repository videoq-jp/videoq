import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlJavascript, staticClosure } from './javascript-budget.mjs';
import { loadGraph, measureBuild, mergeGraphs } from './javascript-budget.mjs';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('counts module and preload scripts without counting JSON-LD and stylesheet links', () => {
  assert.deepEqual(htmlJavascript('<script type="application/ld+json">{}</script><script src="/assets/a.js?v=1"></script><link rel="modulepreload" href="/assets/a.js"><link rel="preload" as="script" href="/assets/b.js"><link rel="stylesheet" href="/assets/c.css">'), ['assets/a.js', 'assets/b.js']);
  assert.throws(() => htmlJavascript('<script src="https://unaccounted.invalid/a.js"></script>'), /Unaccounted external/);
});

test('budget rejects forbidden dependencies and distinguishes baseline guard from migration target', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'videoq-js-budget-'));
  try {
    await mkdir(join(directory, 'assets'));
    await writeFile(join(directory, 'index.html'), '<script type="module" src="/assets/a.js"></script>');
    await writeFile(join(directory, 'assets/a.js'), 'console.log("client");');
    const graph = { schemaVersion: 1, chunks: [{ file: 'assets/a.js', imports: [], modules: ['node_modules/react/index.js'] }] };
    const route = { name: 'fixture', path: '/', html: 'index.html', regressionLimitGzipBytes: 1000, targetGzipBytes: 1000, targetForbiddenModules: ['node_modules/react/'] };
    let report = await measureBuild({ directory, graph, budgets: { schemaVersion: 1, routes: [route] } });
    assert.equal(report.rows[0].regressionPassed, true);
    assert.equal(report.rows[0].targetPassed, false);
    route.forbiddenModules = ['node_modules/react/'];
    report = await measureBuild({ directory, graph, budgets: { schemaVersion: 1, routes: [route] } });
    assert.equal(report.rows[0].regressionPassed, false);
    route.forbiddenModules = [];
    route.regressionLimitGzipBytes = 1;
    report = await measureBuild({ directory, graph, budgets: { schemaVersion: 1, routes: [route] } });
    assert.equal(report.rows[0].regressionPassed, false);
    route.source = '/src/pages/Missing.tsx';
    await assert.rejects(measureBuild({ directory, graph, budgets: { schemaVersion: 1, routes: [route] } }), /expected one route chunk/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('includes shared static dependencies once, tolerates cycles, excludes interaction imports', () => {
  const chunks = [
    { file: 'a.js', imports: ['b.js', 'shared.js'], dynamicImports: ['interaction.js'] },
    { file: 'b.js', imports: ['shared.js', 'a.js'] },
    { file: 'shared.js', imports: [] },
    { file: 'interaction.js', imports: [] },
  ];
  assert.deepEqual(staticClosure(chunks, ['a.js', 'b.js']), ['a.js', 'b.js', 'shared.js']);
  assert.throws(() => staticClosure(chunks, ['missing.js']), /Missing JavaScript chunk/);
});

test('merges the public-document graph, tolerates its absence, and rejects bad shapes', async () => {
  const a = { schemaVersion: 1, chunks: [{ file: 'a.js', imports: [], modules: [] }] };
  const b = { schemaVersion: 1, chunks: [{ file: 'public.js', imports: [], modules: [] }] };
  assert.deepEqual(mergeGraphs([a, b]).chunks.map(chunk => chunk.file), ['a.js', 'public.js']);
  assert.throws(() => mergeGraphs([a, a]), /Duplicate JavaScript chunk/);
  assert.throws(() => mergeGraphs([a, { schemaVersion: 1 }]), /Unsupported graph schema/);
  const directory = await mkdtemp(join(tmpdir(), 'videoq-js-graph-'));
  try {
    await writeFile(join(directory, 'videoq-javascript-graph.json'), JSON.stringify(a));
    assert.equal((await loadGraph(directory)).chunks.length, 1);
    await writeFile(join(directory, 'videoq-javascript-graph-public.json'), JSON.stringify(b));
    assert.equal((await loadGraph(directory)).chunks.length, 2);
    await writeFile(join(directory, 'videoq-javascript-graph-public.json'), '{}');
    await assert.rejects(loadGraph(directory), /Unsupported graph schema/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
