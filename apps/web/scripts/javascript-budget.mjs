// Static build accounting. This deliberately does not claim browser execution or CWV measurements.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { parse } from 'parse5';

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

// The client build writes the main graph; prerender adds the public-document script in a second file.
export function mergeGraphs(graphs) {
  if (graphs.some(graph => graph?.schemaVersion !== 1 || !Array.isArray(graph.chunks))) throw new Error('Unsupported graph schema');
  const files = graphs.flatMap(graph => graph.chunks.map(chunk => chunk.file));
  const duplicate = files.find((file, index) => files.indexOf(file) !== index);
  if (duplicate) throw new Error(`Duplicate JavaScript chunk across graphs: ${duplicate}`);
  return { schemaVersion: 1, chunks: graphs.flatMap(graph => graph.chunks) };
}

export async function loadGraph(directory) {
  const read = async name => JSON.parse(await readFile(resolve(directory, name), 'utf8'));
  const graphs = [await read('videoq-javascript-graph.json')];
  try { graphs.push(await read('videoq-javascript-graph-public.json')); } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  return mergeGraphs(graphs);
}

export async function measureBuild({ directory, graph, budgets }) {
  if (graph.schemaVersion !== 1 || budgets.schemaVersion !== 1) throw new Error('Unsupported budget/graph schema');
  const rows = [];
  for (const route of budgets.routes) {
    const html = await readFile(resolve(directory, route.html), 'utf8');
    const roots = htmlJavascript(html);
    if (route.source) {
      const matches = graph.chunks.filter(chunk => chunk.modules.some(id => `/${id}`.endsWith(route.source)));
      if (matches.length !== 1) throw new Error(`${route.name}: expected one route chunk for ${route.source}, got ${matches.length}`);
      roots.push(matches[0].file);
    }
    const files = staticClosure(graph.chunks, roots);
    const inline = inlineJavascript(html);
    const contents = [...await Promise.all(files.map(file => readFile(resolve(directory, file)))), ...inline];
    const modules = graph.chunks.filter(chunk => files.includes(chunk.file)).flatMap(chunk => chunk.modules);
    const gzipBytes = contents.reduce((sum, content) => sum + gzipSync(content, { level: 9 }).length, 0);
    const forbidden = (route.forbiddenModules ?? []).filter(pattern => modules.some(id => id.includes(pattern)));
    const targetForbidden = (route.targetForbiddenModules ?? []).filter(pattern => modules.some(id => id.includes(pattern)));
    rows.push({
      name: route.name, path: route.path, htmlBytes: Buffer.byteLength(html),
      inlineJavascriptBytes: inline.reduce((sum, content) => sum + content.length, 0),
      javascriptBytes: contents.reduce((sum, content) => sum + content.length, 0), gzipBytes,
      regressionLimitGzipBytes: route.regressionLimitGzipBytes, targetGzipBytes: route.targetGzipBytes,
      regressionPassed: gzipBytes <= route.regressionLimitGzipBytes && forbidden.length === 0,
      targetPassed: gzipBytes <= route.targetGzipBytes && targetForbidden.length === 0, forbidden, targetForbidden, files,
    });
  }
  return {
    schemaVersion: 1,
    method: 'HTML scripts/preloads + transitive static chunk imports + named route chunk + executable inline script bodies; individual gzip level 9 sums (inline is also part of HTML, not additive wire transfer); dynamic imports excluded until explicitly selected. Not observed browser transfers or execution.',
    rows,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const web = resolve(import.meta.dirname, '..');
  const report = await measureBuild({
    directory: resolve(web, 'dist'),
    graph: await loadGraph(resolve(web, 'node_modules/.cache')),
    budgets: JSON.parse(await readFile(resolve(web, 'javascript-budgets.json'), 'utf8')),
  });
  const outputIndex = process.argv.indexOf('--output');
  if (outputIndex !== -1) await writeFile(process.argv[outputIndex + 1], JSON.stringify(report, null, 2) + '\n');
  console.table(report.rows.map(({ name, gzipBytes, regressionLimitGzipBytes, targetGzipBytes, regressionPassed, targetPassed }) => ({ name, gzipBytes, regressionLimitGzipBytes, targetGzipBytes, regressionPassed, targetPassed })));
  const target = process.argv.includes('--target');
  if (report.rows.some(row => !row.regressionPassed || (target && !row.targetPassed))) process.exitCode = 1;
}
