import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { assembleRelease, inventory, verifyInventory, PROFILES, LOCK_SHA256, LEGACY_ARCHIVE_SHA256 } from './assemble-retained-release.mjs';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function fixture(run) {
  const dir = await mkdtemp(join(await realpath(tmpdir()), 'videoq-release-'));
  try {
    const lineage = { source: 'a'.repeat(40), tree: 'b'.repeat(40), lockSha256: LOCK_SHA256, node: 'v26.13.1', npm: '12.2.3', wrangler: '4.169.1', ci: null };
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
    const options = { inputs, lineage, retention: { archiveSha256: LEGACY_ARCHIVE_SHA256, manifestSha256: 'c'.repeat(64), contractSha256: 'd'.repeat(64) }, output: join(dir, 'release') };
    await run({ dir, options, async edit(profile, change) {
      const input = inputs[profile], manifest = JSON.parse(await readFile(input.manifest)); change(manifest);
      const bytes = JSON.stringify(manifest); await writeFile(input.manifest, bytes); input.manifestSha256 = hash(bytes);
    } });
  } finally { await rm(dir, { recursive: true, force: true }); }
}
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
