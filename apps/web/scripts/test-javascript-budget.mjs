import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlJavascript, staticClosure } from './javascript-budget.mjs';
import { measureBuild } from './javascript-budget.mjs';
import { automaticDiscoveryPaths, discoveryJavascript } from './rsc-discovery-budget.mjs';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('counts module and preload scripts without counting JSON-LD and stylesheet links', () => {
  assert.deepEqual(htmlJavascript('<script type="application/ld+json">{}</script><script src="/assets/a.js?v=1"></script><link rel="modulepreload" href="/assets/a.js"><link rel="preload" as="script" href="/assets/b.js"><link rel="stylesheet" href="/assets/c.css">'), ['assets/a.js', 'assets/b.js']);
  assert.throws(() => htmlJavascript('<script src="https://unaccounted.invalid/a.js"></script>'), /Unaccounted external/);
});

test('counts literal bootstrap imports while keeping serialized content out of the dependency graph', () => {
  const html = `<script type="module">const content="import('/content-only.js')";import('/assets/entry.js').catch(()=>{});</script>`;
  assert.deepEqual(htmlJavascript(html), ['assets/entry.js']);
  assert.throws(() => htmlJavascript('<script>import(window.entry)</script>'), /Unaccounted dynamic import/);
  assert.throws(() => htmlJavascript('<script>import("https://unaccounted.invalid/entry.js")</script>'), /Unaccounted external/);
});

test('requires rendered RSC HTML and follows its bootstrap dependencies rather than a SPA shell', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'videoq-rsc-budget-'));
  try {
    await mkdir(join(directory, 'assets'));
    await writeFile(join(directory, 'assets/entry.js'), 'console.log("entry");');
    const graph = { schemaVersion: 1, chunks: [{ file: 'assets/entry.js', imports: [], modules: ['src/rsc/client.ts'] }] };
    const budgets = { schemaVersion: 1, routes: [{ name: 'dashboard', rscDocument: 'dashboard', regressionLimitGzipBytes: 1000, targetGzipBytes: 1000 }] };
    await assert.rejects(measureBuild({ directory, graph, budgets }), /Missing rendered document/);
    const report = await measureBuild({ directory, graph, budgets, flight: { dashboard: { files: [], payloadBytes: 0 } }, documents: { dashboard: '<script type="module">import("/assets/entry.js")</script>' } });
    assert.deepEqual(report.rows[0].files, ['assets/entry.js']);
    assert.equal(report.rows[0].targetPassed, true);
    assert.ok(report.rows[0].inlineJavascriptBytes > 0);
    await assert.rejects(measureBuild({ directory, graph, budgets, flight: { dashboard: { files: [], payloadBytes: 0 } }, documents: { dashboard: '<a href="/legacy" data-discover="true">Legacy</a><script>import("/assets/entry.js")</script>' } }), /automatic route discovery/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('keeps SPA and RSC module graphs separate when the same source appears in both builds', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'videoq-dual-budget-'));
  try {
    await writeFile(join(directory, 'spa.html'), '<script src="/spa.js"></script>');
    await writeFile(join(directory, 'spa.js'), 'console.log("spa");');
    await writeFile(join(directory, 'rsc.js'), 'console.log("rsc");');
    const chunk = file => ({ file, imports: [], modules: ['src/page.tsx'] });
    const limits = { regressionLimitGzipBytes: 1000, targetGzipBytes: 1000 };
    const report = await measureBuild({ directory, graph: { schemaVersion: 1, chunks: [chunk('spa.js')] },
      rscGraph: { schemaVersion: 1, chunks: [chunk('rsc.js')] }, flight: { home: { files: [], payloadBytes: 0 } }, documents: { home: '<script>import("/rsc.js")</script>' },
      budgets: { schemaVersion: 1, routes: [{ name: 'legacy', html: 'spa.html', source: '/src/page.tsx', ...limits }, { name: 'server', rscDocument: 'home', ...limits }] } });
    assert.deepEqual(report.rows.map(row => row.files), [['spa.js'], ['rsc.js']]);
  } finally { await rm(directory, { recursive: true, force: true }); }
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


test('accounts for route-discovery imports and rejects unknown references', () => {
  assert.deepEqual(automaticDiscoveryPaths('<a data-discover="true" href="/en/?q=1">EN</a><a href="/legacy">Other</a><form data-discover="true" action="/search"></form>'), ['/en/', '/search']);
  assert.throws(() => automaticDiscoveryPaths('<a data-discover="true" href="https://other.invalid/">Other</a>'), /external route discovery/);
  const flight = '1:I["dashboard",[],"meta",1]\n2:I["dashboard",[],"meta",1]\n0:{"type":"manifest"}';
  assert.deepEqual(discoveryJavascript(flight, { dashboard: { js: ['/assets/home.js', '/assets/shared.js'] } }), ['assets/home.js', 'assets/shared.js']);
  assert.throws(() => discoveryJavascript(flight, {}), /Unaccounted discovery client reference/);
  assert.throws(() => discoveryJavascript('0:{}', {}), /Missing discovery import records/);
});

test('adds captured discovery dependencies to the same forbidden-module and gzip checks', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'videoq-discovery-budget-'));
  try {
    await writeFile(join(directory, 'entry.js'), 'console.log("entry");');
    await writeFile(join(directory, 'discovered.js'), 'console.log("discovered");');
    const graph = { schemaVersion: 1, chunks: [
      { file: 'entry.js', imports: [], modules: ['entry.ts'] },
      { file: 'discovered.js', imports: [], modules: ['forbidden.ts'] },
    ] };
    const options = { directory, graph,
      budgets: { schemaVersion: 1, routes: [{ name: 'home', path: '/', rscDocument: 'home', forbiddenModules: ['forbidden.ts'], regressionLimitGzipBytes: 1000, targetGzipBytes: 1000 }] },
      documents: { home: '<script src="/entry.js"></script><a data-discover="true" href="/en/">EN</a>' },
      flight: { home: { files: ['entry.js'], payloadBytes: 100 } },
      discovery: { home: { paths: ['/en/'], files: ['discovered.js'], payloadBytes: 200 } },
    };
    const report = await measureBuild(options);
    assert.deepEqual(report.rows[0].files, ['discovered.js', 'entry.js']);
    assert.equal(report.rows[0].regressionPassed, false);
    assert.equal(report.rows[0].discoveryPayloadBytes, 200);
    options.discovery.home.paths = ['/other'];
    await assert.rejects(measureBuild(options), /unaccounted client dependencies/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('counts ancestor route references from the initial Flight even without HTML preloads or discovery links', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'videoq-flight-budget-'));
  try {
    await writeFile(join(directory, 'entry.js'), 'console.log("entry");');
    await writeFile(join(directory, 'ancestor.js'), 'console.log("ancestor");');
    const options = { directory, graph: { schemaVersion: 1, chunks: [
      { file: 'entry.js', imports: [], modules: ['entry.ts'] },
      { file: 'ancestor.js', imports: [], modules: ['forbidden-ancestor.ts'] },
    ] }, budgets: { schemaVersion: 1, routes: [{ name: 'library', rscDocument: 'library', regressionLimitGzipBytes: 1000, targetGzipBytes: 1000, forbiddenModules: ['forbidden-ancestor.ts'] }] },
    documents: { library: '<script src="/entry.js"></script>' } };
    await assert.rejects(measureBuild(options), /missing initial Flight/);
    const report = await measureBuild({ ...options, flight: { library: { files: ['ancestor.js'], payloadBytes: 200 } } });
    assert.deepEqual(report.rows[0].files, ['ancestor.js', 'entry.js']);
    assert.equal(report.rows[0].regressionPassed, false);
    assert.equal(report.rows[0].initialFlightBytes, 200);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
