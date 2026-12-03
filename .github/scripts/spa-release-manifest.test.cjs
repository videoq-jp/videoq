const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { create, verify, regularBytes } = require('./spa-release-manifest.cjs');

test('bounded reads keep the opened inode when its pathname is replaced', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'spa-fd-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const target = path.join(directory, 'target');
  const replacement = path.join(directory, 'replacement');
  fs.writeFileSync(target, 'original');
  fs.writeFileSync(replacement, 'replacement');
  const read = fs.readSync;
  let replaced = false;
  fs.readSync = (...args) => {
    if (!replaced) { replaced = true; fs.renameSync(replacement, target); }
    return read(...args);
  };
  try { assert.equal(regularBytes(target, 64).toString(), 'original'); }
  finally { fs.readSync = read; }
  assert.equal(fs.readFileSync(target, 'utf8'), 'replacement');
  assert.throws(() => regularBytes(target, 2), /OVERSIZE/);
  const link = path.join(directory, 'symlink');
  fs.symlinkSync(target, link);
  assert.throws(() => regularBytes(link, 64), { code: 'ELOOP' });
});

test('SPA inventory binds source/tree/lock and rejects mutated bytes or extra Worker files', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'spa-inventory-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.mkdirSync(path.join(directory, 'web/assets'), { recursive: true });
  fs.mkdirSync(path.join(directory, 'web/worker'));
  fs.writeFileSync(path.join(directory, 'web/assets/app-shell.html'), '<div id="root"></div>');
  const worker = path.join(directory, 'web/worker/index.js');
  fs.writeFileSync(worker, 'export default {}');
  const source = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  create(directory, source);
  assert.equal(verify(directory, source).profile, 'spa');
  assert.throws(() => verify(directory, 'a'.repeat(40)), /CHECKOUT_MISMATCH/);
  const manifest = path.join(directory, 'spa-release.json');
  const original = fs.readFileSync(manifest);
  const changed = JSON.parse(original);
  changed.lockSha256 = 'a'.repeat(64);
  fs.writeFileSync(manifest, JSON.stringify(changed));
  assert.throws(() => verify(directory, source), /LINEAGE_MISMATCH/);
  fs.writeFileSync(manifest, original);
  fs.writeFileSync(worker, 'changed');
  assert.throws(() => verify(directory, source), /PAYLOAD_MISMATCH/);
  fs.writeFileSync(worker, 'export default {}');
  fs.symlinkSync(worker, path.join(directory, 'web/worker/other.js'));
  assert.throws(() => verify(directory, source), /NON_REGULAR_FILE/);
});
