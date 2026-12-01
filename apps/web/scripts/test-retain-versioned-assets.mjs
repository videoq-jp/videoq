import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse } from 'acorn';
import { retainAssets, retainFromConfig, installRetainedAssets } from './retain-versioned-assets.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const source = 'a'.repeat(40);
async function fixture(t, contents = { 'assets/entry-abcdefgh.js': 'import "./style-abcdefgh.css";',
  'assets/style-abcdefgh.css': '@font-face{src:url(./font-abcdefgh.woff2)}', 'assets/font-abcdefgh.woff2': 'font' }) {
  const directory = await mkdtemp(join(tmpdir(), 'videoq-retain-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const root = join(directory, 'input'); await mkdir(root);
  const manifest = { source, files: [] };
  for (const [name, value] of Object.entries(contents)) {
    await mkdir(join(root, 'public', name, '..'), { recursive: true });
    const data = Buffer.from(value); await writeFile(join(root, 'public', name), data);
    manifest.files.push({ path: 'public/' + name, bytes: data.length, sha256: hash(data) });
  }
  const file = join(directory, 'manifest.json');
  const input = { root, manifest: file, source, publicPrefix: 'public', provenance: 'local-production-bundle', assets: Object.keys(contents).filter((p) => !p.endsWith('.map')) };
  async function pin() { const bytes = Buffer.from(JSON.stringify(manifest)); await writeFile(file, bytes); input.manifestSha256 = hash(bytes); }
  await pin();
  return { directory, root, manifest, input, pin, config: { schema: 1, output: join(directory, 'output'), artifacts: [input] } };
}

test('copies complete public union, dedupes and preserves input bytes; reproducible manifest', async (t) => {
  const f = await fixture(t);
  f.config.artifacts.push({ ...f.input });
  const before = await readFile(f.input.manifest);
  const a = await retainAssets(f.config);
  const b = await retainAssets({ ...f.config, output: join(f.directory, 'second') });
  assert.equal(a.files.length, 3); assert.equal(a.references.length, 4);
  assert.equal(a.manifestSha256, b.manifestSha256);
  assert.deepEqual(await readFile(f.input.manifest), before);
  assert.equal((await readFile(join(a.output, 'assets/font-abcdefgh.woff2'))).toString(), 'font');
  await assert.rejects(retainAssets(f.config), /EEXIST/);
});
test('requires pinned config/manifest and archive provenance', async (t) => {
  const f = await fixture(t);
  const path = join(f.directory, 'config.json'); const bytes = Buffer.from(JSON.stringify(f.config)); await writeFile(path, bytes);
  await assert.rejects(retainFromConfig(path, '0'.repeat(64)), /digest/);
  f.input.manifestSha256 = '0'.repeat(64); await assert.rejects(retainAssets(f.config), /digest/);
  await f.pin(); delete f.input.provenance; await assert.rejects(retainAssets(f.config), /provenance/);
  const archive = join(f.directory, 'source.zip'); await writeFile(archive, 'trusted archive');
  f.input.archive = archive; f.input.archiveSha256 = hash('trusted archive');
  f.manifest.archiveSha256 = f.input.archiveSha256; await f.pin();
  await retainAssets(f.config);
});
test('rejects tampering, missing bytes and undeclared files', async (t) => {
  const f = await fixture(t);
  const path = join(f.root, 'public/assets/entry-abcdefgh.js');
  await writeFile(path, 'tampered'); await assert.rejects(retainAssets(f.config), /hash\/bytes/);
  await rm(path); await assert.rejects(retainAssets(f.config), /ENOENT/);
  await writeFile(path, 'import "./style-abcdefgh.css";');
  await writeFile(join(f.root, 'private.txt'), 'private'); await assert.rejects(retainAssets(f.config), /undeclared/);
});
for (const path of ['../escape', '/absolute', 'C:/absolute', 'public/../escape', 'public/asset%2fescape', 'public\\escape']) {
  test(`rejects unsafe path ${path}`, async (t) => {
    const f = await fixture(t); f.manifest.files[0].path = path; await f.pin();
    await assert.rejects(retainAssets(f.config), /unsafe entry/);
  });
}
test('rejects symlink input and overlapping output', async (t) => {
  const f = await fixture(t); const path = join(f.root, 'public/assets/font-abcdefgh.woff2');
  await rm(path); await symlink(f.input.manifest, path); await assert.rejects(retainAssets(f.config), /symlink/);
  f.config.output = join(f.root, 'output'); await assert.rejects(retainAssets(f.config), /overlapping/);
});
test('rejects private selection and incomplete public closure', async (t) => {
  const f = await fixture(t);
  f.input.assets.push('server/private.js'); await assert.rejects(retainAssets(f.config), /private/);
  f.input.assets.pop(); f.input.assets.pop(); await assert.rejects(retainAssets(f.config), /incomplete/);
});
test('rejects missing literal references, bare imports and symbolic asset URL', async (t) => {
  for (const code of ['import "./missing-abcdefgh.js";', 'import "bare";', 'new URL(name, import.meta.url)']) {
    const f = await fixture(t, { 'assets/entry-abcdefgh.js': code });
    await assert.rejects(retainAssets(f.config), /reference|symbolic/);
  }
});
test('route.module requires exact pinned review and resolves declared module URLs', async (t) => {
  const f = await fixture(t, { 'assets/router-abcdefgh.js': 'export const load = (route) => import(route.module);' });
  await assert.rejects(retainAssets(f.config), /symbolic/);
  f.input.symbolicImports = { 'assets/router-abcdefgh.js': [{ expression: 'route.module', mode: 'rsc-payload-route-cache', moduleUrls: [] }] };
  await retainAssets(f.config);
  f.config.output = join(f.directory, 'second');
  f.input.symbolicImports['assets/router-abcdefgh.js'][0].moduleUrls = ['./missing-abcdefgh.js'];
  await assert.rejects(retainAssets(f.config), /reference/);
});
test('rejects same-name different content across verified artifacts', async (t) => {
  const a = await fixture(t, { 'assets/entry-abcdefgh.js': 'export const a = 1;' });
  const b = await fixture(t, { 'assets/entry-abcdefgh.js': 'export const a = 2;' });
  a.config.artifacts.push(b.input); await assert.rejects(retainAssets(a.config), /different-content/);
});
test('64MiB cap fails before reading oversized entry; aggregate does not accept >3 artifacts', async (t) => {
  const f = await fixture(t); f.manifest.files[0].bytes = 64 * 1024 * 1024 + 1; await f.pin();
  await assert.rejects(retainAssets(f.config), /64MiB/);
  f.config.artifacts = Array(4).fill(f.input); await assert.rejects(retainAssets(f.config), /configuration/);
});

const preloadCode = (extra = '', indices = '[0]', table = '["assets/dep-abcdefgh.js"]', prefix = '`/`+e') => `
const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=${table})))=>i.map(i=>d[i]);
const prefix=function(e){return ${prefix}};
const preload=function(base,deps,importer){function resolve(e){return import.meta.resolve?new URL(import.meta.resolve(e)):new URL(e,import.meta.url)}return deps.map(d=>resolve(prefix(d,importer)))};
preload(()=>import(\`./dep-abcdefgh.js\`),__vite__mapDeps(${indices}));${extra}
export {preload as p};`;
function pinPreload(f, code) {
  const ast = parse(code, { ecmaVersion: 'latest', sourceType: 'module' });
  const vars = ast.body.flatMap((n) => n.declarations ?? []);
  const at = (name) => vars.find((n) => n.id.name === name);
  const sliceHash = (n) => hash(code.slice(n.start, n.end));
  const common = { file: 'assets/entry-abcdefgh.js', fileSha256: hash(code) };
  const calls = ast.body.filter((n) => n.type === 'ExpressionStatement' && n.expression.type === 'CallExpression' && n.expression.callee.name === 'preload').map((n) => n.expression);
  const table = []; const visit = (n) => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'ArrayExpression') table.push(n);
    for (const v of Object.values(n)) if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object') visit(v);
  }; visit(at('__vite__mapDeps'));
  f.input.preloadTables = [{ ...common, binding: '__vite__mapDeps', sha256: sliceHash(at('__vite__mapDeps')), entries: table[0].elements.map((n) => n?.value) }];
  f.input.preloadHelpers = [{ ...common, binding: 'preload', sha256: sliceHash(at('preload')),
    prefix: { binding: 'prefix', sha256: sliceHash(at('prefix')) }, exports: ['p'],
    calls: calls.map((call) => ({ ...common, start: call.start, sha256: sliceHash(call) })) }];
}
async function preloadFixture(t, code) {
  const f = await fixture(t, { 'assets/entry-abcdefgh.js': code, 'assets/dep-abcdefgh.js': 'export const value=1;' });
  pinPreload(f, code); return f;
}
test('reviewed preload resolves finite table and literal templates; lexical shadows stay separate', async (t) => {
  const code = preloadCode('function shadow(preload){preload("unrelated")};');
  const f = await preloadFixture(t, code); const result = await retainAssets(f.config);
  assert.equal(result.files.length, 2); assert.ok(result.references.some((r) => r.target === 'assets/dep-abcdefgh.js'));
});
test('reviewed file/helper/table hashes cannot be substituted', async (t) => {
  for (const field of ['file', 'helper', 'table']) {
    const f = await preloadFixture(t, preloadCode());
    if (field === 'file') f.input.preloadHelpers[0].fileSha256 = '0'.repeat(64);
    if (field === 'helper') f.input.preloadHelpers[0].sha256 = '0'.repeat(64);
    if (field === 'table') f.input.preloadTables[0].sha256 = '0'.repeat(64);
    await assert.rejects(retainAssets(f.config), /hash|slice/);
  }
});
for (const [label, extra] of [
  ['alias escape', 'const escaped=preload;'], ['helper mutation', 'preload=()=>{};'],
  ['table mutation', '__vite__mapDeps.f=[];'], ['table escape', 'const escaped=__vite__mapDeps;'],
  ['prefix mutation', 'prefix=()=>"https://external.invalid/";'],
  ['argument override', '__vite__mapDeps([0],()=>{});'],
]) test(`rejects ${label} even with repinned bytes`, async (t) => {
  const f = await preloadFixture(t, preloadCode(extra));
  await assert.rejects(retainAssets(f.config), /escape|mutation/);
});
for (const indices of ['[1]', '[-1]', '[,0]', '[...indices]', '[index]']) test(`rejects non-finite indices ${indices}`, async (t) => {
  const f = await preloadFixture(t, preloadCode('', indices));
  await assert.rejects(retainAssets(f.config), /index\/hole\/spread/);
});
test('rejects missing/table holes/spread and external origin with repinned hashes', async (t) => {
  for (const table of ['["assets/missing-abcdefgh.js"]', '[,"assets/dep-abcdefgh.js"]', '[...table]']) {
    const f = await preloadFixture(t, preloadCode('', '[0]', table));
    await assert.rejects(retainAssets(f.config), /table/);
  }
  const f = await preloadFixture(t, preloadCode('', '[0]', undefined, '"https://external.invalid/"+e'));
  await assert.rejects(retainAssets(f.config), /origin/);
});
test('namespace import and re-export from helper module are rejected', async (t) => {
  for (const code of ['import * as helper from "./entry-abcdefgh.js";', 'export {p} from "./entry-abcdefgh.js";']) {
    const f = await fixture(t, { 'assets/entry-abcdefgh.js': preloadCode(), 'assets/dep-abcdefgh.js': code });
    pinPreload(f, preloadCode()); await assert.rejects(retainAssets(f.config), /namespace\/re-export/);
  }
});
test('interpolated import template remains unknown; literal template is accepted', async (t) => {
  const f = await fixture(t, { 'assets/entry-abcdefgh.js': 'import(`./${name}.js`)' });
  await assert.rejects(retainAssets(f.config), /symbolic/);
});
test('source-map callback is classified without copying maps or allowing changed endpoint', async (t) => {
  const code = 'function sourceMap(filename,environment){const url=new URL(`/__vite_rsc_findSourceMapURL`,import.meta.url);url.searchParams.set("filename",filename);url.searchParams.set("environmentName",environment);return url.toString()}export const options={findSourceMapURL:sourceMap};';
  for (const path of ['/__vite_rsc_findSourceMapURL', '/private.map']) {
    const text = code.replace('/__vite_rsc_findSourceMapURL', path);
    const f = await fixture(t, { 'assets/entry-abcdefgh.js': text });
    const fn = parse(text, { ecmaVersion: 'latest', sourceType: 'module' }).body[0];
    f.input.nonAssetCallbacks = [{ file: 'assets/entry-abcdefgh.js', fileSha256: hash(text), binding: 'sourceMap', kind: 'rsc-source-map-url', sha256: hash(text.slice(fn.start, fn.end)) }];
    if (path.endsWith('.map')) await assert.rejects(retainAssets(f.config), /non-asset URL/);
    else { const result = await retainAssets(f.config); assert.equal(result.files.length, 1); assert.equal(result.references.length, 0); }
  }
});
test('build installation preserves current bytes, rejects collision/symlink and output tamper', async (t) => {
  const f = await fixture(t); const retained = await retainAssets(f.config);
  const dist = join(f.directory, 'dist'); await mkdir(dist);
  await installRetainedAssets(dist, retained); await installRetainedAssets(dist, retained);
  const name = 'assets/entry-abcdefgh.js';
  await writeFile(join(dist, name), 'different');
  await assert.rejects(installRetainedAssets(dist, retained), /collision/);
  await rm(join(dist, 'assets'), { recursive: true });
  await symlink(join(f.root, 'public/assets'), join(dist, 'assets'));
  await assert.rejects(installRetainedAssets(dist, retained), /symlink/);
  await rm(join(dist, 'assets')); await writeFile(join(retained.output, name), 'tampered');
  await assert.rejects(installRetainedAssets(dist, retained), /changed/);
});
test('rejects changed table dataflow despite valid strings and repinned slice', async (t) => {
  const code = preloadCode().replace('i.map(i=>d[i])', 'i.map(i=>"https://external.invalid/"+d[i])');
  const f = await preloadFixture(t, code);
  await assert.rejects(retainAssets(f.config), /table dataflow/);
});
test('retained union cannot push an individually valid artifact beyond 64MiB', async (t) => {
  const a = await fixture(t, { 'assets/fontA-abcdefgh.woff2': Buffer.alloc(32 * 1024 * 1024) });
  const b = await fixture(t, { 'assets/fontB-abcdefgh.woff2': Buffer.alloc(33 * 1024 * 1024) });
  a.config.artifacts.push(b.input);
  await assert.rejects(retainAssets(a.config), /retained artifact exceeds 64MiB/);
  await assert.rejects(readFile(join(a.config.output, 'retention-manifest.json')), /ENOENT/);
});
test('pinned manifests reject symlinks and directories rather than following/reading them', async (t) => {
  const f = await fixture(t); const link = join(f.directory, 'manifest-link.json');
  await symlink(f.input.manifest, link);
  await assert.rejects(retainFromConfig(link, f.input.manifestSha256), /ELOOP|symlink/);
  await assert.rejects(retainFromConfig(f.root, f.input.manifestSha256), /non-regular/);
});
