// Static build accounting. This deliberately does not claim browser execution or CWV measurements.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { parse } from 'parse5';
import { parse as parseJavascript } from 'acorn';
import { automaticDiscoveryPaths } from './rsc-discovery-budget.mjs';

export function htmlJavascript(html) {
  const files = new Set();
  const visit = node => {
    const attrs = Object.fromEntries((node.attrs ?? []).map(a => [a.name, a.value]));
    const source = node.tagName === 'script' ? attrs.src
      : node.tagName === 'link' && ['modulepreload', 'preload'].includes(attrs.rel) && (attrs.rel === 'modulepreload' || attrs.as === 'script') ? attrs.href : undefined;
    if (source) {
      const url = new URL(source, 'https://build.invalid/');
      if (url.origin !== 'https://build.invalid') throw new Error(`Unaccounted external JavaScript: ${source}`);
      files.add(decodeURIComponent(url.pathname).replace(/^\//, ''));
    }
    if (node.tagName === 'script' && !attrs.src && (!attrs.type || ['module', 'text/javascript', 'application/javascript'].includes(attrs.type))) {
      const code = (node.childNodes ?? []).map(child => child.value ?? '').join('');
      const imports = value => {
        if (!value || typeof value !== 'object') return;
        if (value.type === 'ImportExpression') {
          if (value.source.type !== 'Literal' || typeof value.source.value !== 'string') throw new Error('Unaccounted dynamic import in HTML');
          const target = new URL(value.source.value, 'https://build.invalid/');
          if (target.origin !== 'https://build.invalid') throw new Error(`Unaccounted external JavaScript: ${value.source.value}`);
          files.add(decodeURIComponent(target.pathname).replace(/^\//, ''));
        }
        for (const child of Object.values(value)) {
          if (Array.isArray(child)) child.forEach(imports);
          else if (child && typeof child === 'object') imports(child);
        }
      };
      imports(parseJavascript(code, { ecmaVersion: 'latest', sourceType: 'module' }));
    }
    for (const child of node.childNodes ?? []) visit(child);
  };
  visit(parse(html));
  return [...files];
}

export function staticClosure(chunks, roots) {
  const index = new Map(chunks.map(chunk => [chunk.file, chunk]));
  const seen = new Set();
  const visit = file => {
    if (seen.has(file)) return;
    const chunk = index.get(file);
    if (!chunk) throw new Error(`Missing JavaScript chunk: ${file}`);
    seen.add(file);
    chunk.imports.forEach(visit);
  };
  roots.forEach(visit);
  return [...seen].sort();
}

function inlineJavascript(html) {
  const scripts = [];
  const visit = node => {
    const attrs = Object.fromEntries((node.attrs ?? []).map(a => [a.name, a.value]));
    if (node.tagName === 'script' && !attrs.src && (!attrs.type || ['module', 'text/javascript', 'application/javascript'].includes(attrs.type))) {
      scripts.push(Buffer.from((node.childNodes ?? []).map(child => child.value ?? '').join('')));
    }
    for (const child of node.childNodes ?? []) visit(child);
  };
  visit(parse(html));
  return scripts.filter(script => script.length > 0);
}

export async function measureBuild({ directory, graph, budgets, documents = {}, discovery = {}, flight = {}, rscGraph = graph }) {
  if (graph.schemaVersion !== 1 || budgets.schemaVersion !== 1) throw new Error('Unsupported budget/graph schema');
  const rows = [];
  for (const route of budgets.routes) {
    const routeGraph = route.rscDocument ? rscGraph : graph;
    const html = route.rscDocument ? documents[route.rscDocument] : await readFile(resolve(directory, route.html), 'utf8');
    if (typeof html !== 'string') throw new Error(`Missing rendered document for ${route.name}`);
    const roots = htmlJavascript(html);
    if (route.rscDocument) {
      const captured = flight[route.rscDocument];
      if (!captured || !Array.isArray(captured.files)) throw new Error(`${route.name}: missing initial Flight dependency evidence`);
      roots.push(...captured.files);
    }
    const paths = route.rscDocument ? automaticDiscoveryPaths(html, route.path) : [];
    if (paths.length) {
      const captured = discovery[route.rscDocument];
      if (!captured || JSON.stringify(captured.paths) !== JSON.stringify(paths) || !captured.files?.length) throw new Error(`${route.name}: automatic route discovery loads unaccounted client dependencies`);
      roots.push(...captured.files);
    }
    if (route.source) {
      const matches = routeGraph.chunks.filter(chunk => chunk.modules.some(id => `/${id}`.endsWith(route.source)));
      if (matches.length !== 1) throw new Error(`${route.name}: expected one route chunk for ${route.source}, got ${matches.length}`);
      roots.push(matches[0].file);
    }
    const files = staticClosure(routeGraph.chunks, roots);
    const inline = inlineJavascript(html);
    const contents = [...await Promise.all(files.map(file => readFile(resolve(directory, file)))), ...inline];
    const modules = routeGraph.chunks.filter(chunk => files.includes(chunk.file)).flatMap(chunk => chunk.modules);
    const gzipBytes = contents.reduce((sum, content) => sum + gzipSync(content, { level: 9 }).length, 0);
    const forbidden = (route.forbiddenModules ?? []).filter(pattern => modules.some(id => id.includes(pattern)));
    const targetForbidden = (route.targetForbiddenModules ?? []).filter(pattern => modules.some(id => id.includes(pattern)));
    rows.push({
      name: route.name, path: route.path, htmlBytes: Buffer.byteLength(html),
      initialFlightBytes: flight[route.rscDocument]?.payloadBytes ?? 0,
      discoveryPayloadBytes: discovery[route.rscDocument]?.payloadBytes ?? 0,
      inlineJavascriptBytes: inline.reduce((sum, content) => sum + content.length, 0),
      javascriptBytes: contents.reduce((sum, content) => sum + content.length, 0), gzipBytes,
      regressionLimitGzipBytes: route.regressionLimitGzipBytes, targetGzipBytes: route.targetGzipBytes,
      regressionPassed: gzipBytes <= route.regressionLimitGzipBytes && forbidden.length === 0,
      targetPassed: gzipBytes <= route.targetGzipBytes && targetForbidden.length === 0, forbidden, targetForbidden, files,
    });
  }
  return {
    schemaVersion: 1,
    method: 'Actual configured HTML scripts/preloads/literal bootstrap imports + captured initial Flight client references (including ancestor patches) + captured automatic route-discovery client references + transitive static chunk imports + named route chunk + executable inline script bodies; individual gzip level 9 sums (inline is also part of HTML, not additive wire transfer); later dynamic imports excluded until selected. Flight bytes are diagnostic encodings, already embedded in initial HTML, not additional wire transfer. Not observed browser transfers or execution.',
    rows,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const web = resolve(import.meta.dirname, '..');
  const budgets = JSON.parse(await readFile(resolve(web, 'javascript-budgets.json'), 'utf8'));
  const graph = JSON.parse(await readFile(resolve(web, 'node_modules/.cache/videoq-javascript-graph.json'), 'utf8'));
  let documents;
  let rscGraph;
  let discovery;
  let flight;
  if (budgets.routes.some(route => route.rscDocument)) {
    const rsc = JSON.parse(await readFile(resolve(web, 'node_modules/.cache/videoq-rsc-javascript-graph.json'), 'utf8'));
    const captured = JSON.parse(await readFile(resolve(web, 'node_modules/.cache/videoq-rsc-budget-documents.json'), 'utf8'));
    const release = JSON.parse(await readFile(resolve(web, 'build/rsc/release.json'), 'utf8'));
    if (rsc.schemaVersion !== 1 || captured.schemaVersion !== 1 || captured.release !== release.id) throw new Error('Missing or stale RSC build evidence');
    rscGraph = rsc;
    documents = captured.documents;
    discovery = captured.discovery;
    flight = captured.flight;
  }
  const report = await measureBuild({
    directory: resolve(web, 'dist'),
    graph, budgets, documents, discovery, flight, rscGraph,
  });
  const outputIndex = process.argv.indexOf('--output');
  if (outputIndex !== -1) await writeFile(process.argv[outputIndex + 1], JSON.stringify(report, null, 2) + '\n');
  console.table(report.rows.map(({ name, gzipBytes, regressionLimitGzipBytes, targetGzipBytes, regressionPassed, targetPassed }) => ({ name, gzipBytes, regressionLimitGzipBytes, targetGzipBytes, regressionPassed, targetPassed })));
  const target = process.argv.includes('--target');
  if (report.rows.some(row => !row.regressionPassed || (target && !row.targetPassed))) process.exitCode = 1;
}
