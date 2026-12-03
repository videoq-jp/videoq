// Build and verify a source-bound SPA inventory using the trusted checkout.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function regularBytes(target, limit) {
  const fd = fs.openSync(target, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const info = fs.fstatSync(fd);
    if (!info.isFile() || info.size > limit) throw Error('SPA_NON_REGULAR_OR_OVERSIZE_FILE');
    const bytes = Buffer.alloc(info.size + 1);
    let size = 0;
    while (size < bytes.length) {
      const count = fs.readSync(fd, bytes, size, bytes.length - size, null);
      if (!count) break;
      size += count;
    }
    if (size !== info.size) throw Error('SPA_FILE_CHANGED_DURING_READ');
    return bytes.subarray(0, size);
  } finally { fs.closeSync(fd); }
}
function inventory(directory) {
  const files = [];
  let total = 0;
  function visit(relative) {
    const target = path.join(directory, relative);
    const info = fs.lstatSync(target);
    if (info.isSymbolicLink() || (!info.isDirectory() && !info.isFile())) throw Error('SPA_NON_REGULAR_FILE');
    if (info.isDirectory()) {
      for (const name of fs.readdirSync(target).sort()) visit(path.join(relative, name));
    } else {
      const bytes = regularBytes(target, 64 * 1024 * 1024 - total);
      total += bytes.length;
      if (total > 64 * 1024 * 1024) throw Error('SPA_ARTIFACT_LIMIT');
      files.push({ path: relative.replaceAll(path.sep, '/'), bytes: bytes.length, sha256: hash(bytes) });
    }
  }
  visit('web');
  if (!files.some(file => file.path === 'web/worker/index.js') || !files.some(file => file.path === 'web/assets/app-shell.html')) throw Error('SPA_ENTRY_MISSING');
  return files;
}
function expected(source) {
  if (!/^[a-f0-9]{40}$/.test(source ?? '')) throw Error('SPA_SOURCE_REQUIRED');
  const git = args => execFileSync('git', args, { encoding: 'utf8' }).trim();
  if (git(['rev-parse', 'HEAD']) !== source) throw Error('SPA_CHECKOUT_MISMATCH');
  return { source, tree: git(['rev-parse', `${source}^{tree}`]), lockSha256: hash(fs.readFileSync('package-lock.json')) };
}
function create(directory, source) {
  const value = { schema: 1, profile: 'spa', ...expected(source), files: inventory(directory) };
  fs.writeFileSync(path.join(directory, 'spa-release.json'), JSON.stringify(value, null, 2) + '\n');
  return value;
}
function verify(directory, source) {
  const manifestPath = path.join(directory, 'spa-release.json');
  const value = JSON.parse(regularBytes(manifestPath, 2 * 1024 * 1024).toString('utf8'));
  const trusted = expected(source);
  if (value.schema !== 1 || value.profile !== 'spa' || Object.keys(trusted).some(key => value[key] !== trusted[key])) throw Error('SPA_LINEAGE_MISMATCH');
  if (JSON.stringify(value.files) !== JSON.stringify(inventory(directory))) throw Error('SPA_PAYLOAD_MISMATCH');
  return value;
}
module.exports = { create, verify, inventory, regularBytes };
if (require.main === module) {
  const [mode, directory, source] = process.argv.slice(2);
  if (!['create', 'verify'].includes(mode)) throw Error('SPA_MODE_REQUIRED');
  module.exports[mode](directory, source);
}
