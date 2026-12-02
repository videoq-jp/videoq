import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { assembleRelease, inventory, verifyInventory, PROFILES, LOCK_SHA256, LEGACY_ARCHIVE_SHA256, REVIEWED } from './assemble-retained-release.mjs';
import { retainAssets } from './retain-versioned-assets.mjs';
import { parse } from 'acorn';
import { CURRENT_CUSTODY } from './current-web-retention.mjs';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function fixture(run) {
  const dir = await mkdtemp(join(await realpath(tmpdir()), 'videoq-release-'));
  try {
    const lineage = { source: 'a'.repeat(40), tree: 'b'.repeat(40), lockSha256: LOCK_SHA256, node: 'v26.14.0', npm: '12.2.3', wrangler: '4.169.1', ci: null };
    const inputs = {};
    for (const [profile, definition] of Object.entries(PROFILES)) {
      const root = join(dir, profile); await mkdir(join(root, 'web/worker'), { recursive: true });
      await mkdir(join(root, 'web/assets/assets'), { recursive: true });
      await writeFile(join(root, 'web/worker', definition.bundle), `export default {profile:${JSON.stringify(profile)}}`);
      await writeFile(join(root, 'web/assets/app-shell.html'), '<div id="root"></div>');
      await writeFile(join(root, 'web/assets/assets/chunk-abcdefgh.js'), 'export default 1');
      const manifest = join(dir, profile + '.json');
      const bytes = JSON.stringify({ schema: 1, profile, ...lineage, ...definition, files: await inventory(root), commands: { build: ['npm', 'run', 'build', '--workspace', '@videoq/web'] } });
      await writeFile(manifest, bytes);
      inputs[profile] = { root, manifest, manifestSha256: hash(bytes) };
    }
    const options = { inputs, lineage, retention: { currentCustody: CURRENT_CUSTODY, archiveSha256: LEGACY_ARCHIVE_SHA256, manifestSha256: 'c'.repeat(64), contractSha256: 'd'.repeat(64) }, output: join(dir, 'release') };
    await run({ dir, options, async edit(profile, change) {
      const input = inputs[profile], manifest = JSON.parse(await readFile(input.manifest)); change(manifest);
      const bytes = JSON.stringify(manifest); await writeFile(input.manifest, bytes); input.manifestSha256 = hash(bytes);
    } });
  } finally { await rm(dir, { recursive: true, force: true }); }
}
test('current production custody cannot be omitted or replaced by a different artifact', () => fixture(async ({ options }) => {
  for (const currentCustody of [undefined, {...CURRENT_CUSTODY, artifact:'1'}, {...CURRENT_CUSTODY, source:'0'.repeat(40)}, {...CURRENT_CUSTODY, archiveSha256:'0'.repeat(64)}]) {
    await assert.rejects(assembleRelease({...options,retention:{...options.retention,currentCustody}}),/current production custody/);
  }
}));
test('three explicit entry profiles retain byte identity with deterministic manifests and capacity', () => fixture(async ({ dir, options }) => {
  const first = await assembleRelease(options);
  const second = await assembleRelease({ ...options, output: join(dir, 'second') });
  assert.deepEqual(first, second);
  assert.deepEqual(await inventory(options.output), await inventory(join(dir, 'second')));
  assert.equal(first.releases.length, 3); assert.ok(first.totalBytes > 0 && first.totalBytes < 192 * 1024 * 1024);
  for (const profile of Object.keys(PROFILES)) {
    const manifest = JSON.parse(await readFile(join(options.output, profile, 'release-manifest.json')));
    assert.equal(manifest.profile, profile); assert.equal(manifest.entry, PROFILES[profile].entry);
    assert.equal(manifest.lineage.source, options.lineage.source); assert.equal(manifest.retention.archiveSha256, LEGACY_ARCHIVE_SHA256);
  }
  await assert.rejects(assembleRelease(options), /EEXIST/);
}));
for (const [name, change] of [
  ['profile swap', m => { m.profile = 'bridge-spa'; }],
  ['SPA renamed as RSC', m => { m.entry = PROFILES['bridge-spa'].entry; }],
  ['source mismatch', m => { m.source = 'e'.repeat(40); }],
  ['tree mismatch', m => { m.tree = 'e'.repeat(40); }],
  ['lock mismatch', m => { m.lockSha256 = 'e'.repeat(64); }],
  ['escape', m => { m.files[0].path = '../private'; }],
  ['absolute path', m => { m.files[0].path = '/private'; }],
  ['duplicate', m => { m.files.push(m.files[0]); }],
  ['hash mismatch', m => { m.files[0].sha256 = '0'.repeat(64); }],
  ['byte mismatch', m => { m.files[0].bytes++; }],
  ['64MiB excess', m => { m.files[0].bytes = 64 * 1024 * 1024 + 1; }],
]) test(`${name} is rejected before output exists`, () => fixture(async ({ options, edit }) => {
  await edit('rsc', change); await assert.rejects(assembleRelease(options), /Retained release:/);
  await assert.rejects(readFile(join(options.output, 'release-set.json')), /ENOENT/);
}));
test('untrusted ZIP/CI metadata/toolchain and omitted profiles fail closed', () => fixture(async ({ options }) => {
  await assert.rejects(assembleRelease({ ...options, retention: { ...options.retention, archiveSha256: '0'.repeat(64) } }), /untrusted retention/);
  await assert.rejects(assembleRelease({ ...options, lineage: { ...options.lineage, npm: 'other' } }), /toolchain/);
  await assert.rejects(assembleRelease({ ...options, lineage: { ...options.lineage, ci: { repository: 'attacker' } } }), /CI provenance/);
  await assert.rejects(assembleRelease({ ...options, inputs: { rsc: options.inputs.rsc } }), /three explicit/);
}));
test('undeclared entries and symbolic links cannot hide in a pinned inventory', () => fixture(async ({ options }) => {
  const input = options.inputs.rsc;
  await writeFile(join(input.root, 'undeclared'), 'private');
  await assert.rejects(assembleRelease(options), /inventory/);
  await rm(join(input.root, 'undeclared')); await symlink('/etc/passwd', join(input.root, 'escape'));
  await assert.rejects(inventory(input.root), /non-regular/);
}));
test('server and map files cannot enter public assets even with matching inventory', () => fixture(async ({ options, edit }) => {
  const input = options.inputs.rsc;
  await writeFile(join(input.root, 'web/assets/private.map'), 'private');
  const files = await inventory(input.root); await edit('rsc', m => { m.files = files; });
  await assert.rejects(assembleRelease(options), /private asset/);
}));
test('symlinked output parent and input manifest are rejected', () => fixture(async ({ dir, options }) => {
  await symlink(dir, join(dir, 'linked'));
  await assert.rejects(assembleRelease({ ...options, output: join(dir, 'linked/release') }), /symlink/);
  const input = options.inputs.rsc; await symlink(input.manifest, join(dir, 'linked-manifest'));
  input.manifest = join(dir, 'linked-manifest'); await assert.rejects(assembleRelease(options), /symlink|ELOOP/);
}));
test('output cannot modify a pinned input through overlapping roots', () => fixture(async ({ options }) => {
  const before = await inventory(options.inputs.rsc.root);
  await assert.rejects(assembleRelease({ ...options, output: join(options.inputs.rsc.root, 'nested-output') }), /overlaps/);
  assert.deepEqual(await inventory(options.inputs.rsc.root), before);
}));
test('reported total capacity includes each manifest rather than compressed gzip estimates', () => fixture(async ({ options }) => {
  const result = await assembleRelease(options);
  for (const release of result.releases) {
    const entries = await inventory(join(options.output, release.profile));
    assert.equal(release.bytes, entries.reduce((sum, file) => sum + file.bytes, 0));
    assert.equal(release.manifestSha256, entries.find(file => file.path === 'release-manifest.json').sha256);
  }
  const raw = options.inputs.rsc;
  await assert.rejects(verifyInventory(raw.root, [{ path: 'web/worker/rsc.js', bytes: -1, sha256: '0'.repeat(64) }]), /invalid inventory/);
}));

test('6972 build rebinding keeps the reviewed helper/prefix and finite call count', () => {
  const helpers = REVIEWED.contracts.preloadHelpers;
  const before = helpers.find(c => c.file === 'assets/react-BHba6GXo.js');
  const after = helpers.find(c => c.file === 'assets/react-Dl-JqxnC.js');
  assert.notEqual(before.fileSha256, after.fileSha256);
  assert.equal(before.sha256, after.sha256); assert.deepEqual(before.prefix, after.prefix);
  assert.equal(before.calls.length, 82); assert.equal(after.calls.length, 82);
  assert.equal(new Set(after.calls.map(c => c.file + ':' + c.start)).size, 82);
  assert.equal(REVIEWED.contracts.preloadTables.find(c => c.file === after.file).entries.length, 1);
  assert.equal(REVIEWED.contracts.nonAssetCallbacks.find(c => c.file === after.file).sha256,
    REVIEWED.contracts.nonAssetCallbacks.find(c => c.file === before.file).sha256);
});

test('approved dependency rebinding preserves the finite preload graph and callback contracts', () => {
  const helpers = REVIEWED.contracts.preloadHelpers;
  const spa = helpers.find(c => c.file === 'assets/index-BfVsDD2d.js');
  const priorSpa = helpers.find(c => c.file === 'assets/index-C33o2ocB.js');
  assert.equal(spa.binding, 'N');
  assert.equal(spa.sha256, 'c2e3b738491dd219258c48a3cfd7cf3dd7af573c7338a7f3dfb9f49afb1207f1');
  assert.deepEqual(spa.prefix, priorSpa.prefix);
  const react = helpers.find(c => c.file === 'assets/react-Bx5klhp5.js');
  assert.equal(react.sha256, helpers.find(c => c.file === 'assets/react-Dl-JqxnC.js').sha256);
  for (const [helper, count] of [[spa, 22], [react, 82]]) {
    assert.equal(helper.calls.length, count);
    assert.equal(new Set(helper.calls.map(c => c.file + ':' + c.start)).size, count);
  }
  assert.equal(REVIEWED.contracts.preloadTables.find(c => c.file === spa.file).entries.length, 75);
  assert.equal(REVIEWED.contracts.nonAssetCallbacks.find(c => c.file === react.file).sha256,
    REVIEWED.contracts.nonAssetCallbacks.find(c => c.file === 'assets/react-Dl-JqxnC.js').sha256);
  for (const file of ['assets/router-BzGp0Azc.js', 'assets/vendor-router-R1t4Km-i.js']) {
    assert.deepEqual(REVIEWED.contracts.symbolicImports[file],
      [{ expression: 'e.module', mode: 'rsc-payload-route-cache', moduleUrls: [] }]);
  }
});

test('SPA entry rebinding preserves the exact helper and all finite calls', () => {
  const before = REVIEWED.contracts.preloadHelpers.find(c => c.file === 'assets/index-8Esr4PcV.js');
  const after = REVIEWED.contracts.preloadHelpers.find(c => c.file === 'assets/index-C33o2ocB.js');
  assert.equal(after.sha256, before.sha256);
  assert.deepEqual(after.prefix, before.prefix);
  assert.notEqual(after.fileSha256, before.fileSha256);
  assert.equal(after.calls.length, 22);
  assert.equal(new Set(after.calls.map(c => c.file + ':' + c.start)).size, 22);
  assert.equal(REVIEWED.contracts.preloadTables.find(c => c.file === after.file).entries.length, 75);
});

// Exercise the existing AST boundary independently of the outer hash gate.
async function preloadContract(run) {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'videoq-contract-'));
  try {
    const input = join(root, 'input'); await mkdir(join(input, 'public/assets'), { recursive: true });
    const code = 'const map=(i,m=map,d=(m.f||(m.f=["assets/chunk-abcdefgh.js"])))=>i.map(i=>d[i]);' +
      'const prefix=function(p){return "/"+p};const preload=function(load,deps,unused){new URL(prefix(deps[0]),import.meta.url);return load()};' +
      'preload(()=>import("./chunk-abcdefgh.js"),map([0]));export{preload};';
    const main = 'assets/main-abcdefgh.js', dependency = 'assets/chunk-abcdefgh.js';
    const declaration = (text, name) => parse(text, { ecmaVersion: 'latest', sourceType: 'module' }).body
      .filter(n => n.type === 'VariableDeclaration').flatMap(n => n.declarations).find(n => n.id.name === name);
    const slice = (text, node) => hash(text.slice(node.start, node.end));
    const call = parse(code, { ecmaVersion: 'latest', sourceType: 'module' }).body.find(n => n.type === 'ExpressionStatement').expression;
    const helper = { file: main, fileSha256: hash(code), binding: 'preload', sha256: slice(code, declaration(code, 'preload')),
      prefix: { binding: 'prefix', sha256: slice(code, declaration(code, 'prefix')) }, exports: ['preload'],
      calls: [{ file: main, fileSha256: hash(code), start: call.start, sha256: slice(code, call) }] };
    const artifact = { root: input, publicPrefix: 'public', assets: [main, dependency], source: 'a'.repeat(40), provenance: 'local-production-bundle',
      preloadHelpers: [helper], preloadTables: [{ file: main, fileSha256: hash(code), binding: 'map',
        sha256: slice(code, declaration(code, 'map')), entries: [dependency] }] };
    const manifest = join(root, 'manifest.json');
    async function install(text) {
      await writeFile(join(input, 'public', main), text); await writeFile(join(input, 'public', dependency), 'export default 1');
      const files = [main, dependency].map(path => ({ path: 'public/' + path, bytes: Buffer.byteLength(path === main ? text : 'export default 1'), sha256: hash(path === main ? text : 'export default 1') }));
      const bytes = JSON.stringify({ schema: 1, source: artifact.source, files });
      await writeFile(manifest, bytes); artifact.manifest = manifest; artifact.manifestSha256 = hash(bytes);
    }
    await install(code);
    await run({ root, code, artifact, helper, declaration, slice, install });
  } finally { await rm(root, { recursive: true, force: true }); }
}
test('reviewed finite preload passes and an unreviewed changed file fails at the hash gate', () => preloadContract(async ({ root, code, artifact, install }) => {
  const value = await retainAssets({ schema: 1, output: join(root, 'pass'), artifacts: [artifact] });
  assert.ok(value);
  await install(code.replace('return "/"+p', 'return "https://example.invalid/"+p'));
  await assert.rejects(retainAssets({ schema: 1, output: join(root, 'hash-fail'), artifacts: [artifact] }), /reviewed file hash mismatch/);
}));
test('even with rebound file and AST hashes an external preload prefix reaches the semantic rejection', () => preloadContract(async ({ root, code, artifact, helper, declaration, slice, install }) => {
  const changed = code.replace('return "/"+p', 'return "https://example.invalid/"+p');
  await install(changed);
  helper.fileSha256 = hash(changed); helper.prefix.sha256 = slice(changed, declaration(changed, 'prefix'));
  artifact.preloadTables[0].fileSha256 = hash(changed);
  await assert.rejects(retainAssets({ schema: 1, output: join(root, 'shape-fail'), artifacts: [artifact] }), /external preload origin/);
}));
