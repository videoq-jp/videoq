// Release policy is reviewed in the immutable workflow revision, never an input.
const { createHash } = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const { appendFileSync } = require('node:fs');

const BASE = 'c927c956465c72c22e1addf075e5cb36bdae49c3';
const CONTROLS = Object.freeze([
  '.github/workflows/cd.yml',
  '.github/scripts/web-only-release.cjs',
  '.github/scripts/web-only-release.test.cjs',
]);
const SNAPSHOTS = Object.freeze([
  // Reviewed M70d77/R0f95, then R + test-only 2c852170. Full non-control trees.
  'b3783b4a6adcd381c44c7748b927ba42a61756e5317aa3890a6f056ad20a9308',
  'bb660efc5f4163c9812cc9ce8610ef04cc2e65f95111935ae30019b4df5a5af1',
]);
const TARGETS = Object.freeze(['api', 'worker', 'migrate', 'docs', 'web']);
const shaPattern = /^[a-f0-9]{40}$/;

function treeRecords(buffer) {
  return buffer.toString('utf8').split('\0').filter(Boolean).map(record => {
    const match = /^(100644|100755|120000|160000) (blob|commit) ([a-f0-9]{40})\t([^\0\r\n]+)$/.exec(record);
    if (!match) throw new Error('Unsupported release tree entry');
    if ((match[1] === '160000') !== (match[2] === 'commit')) throw new Error('Invalid tree object type');
    return { record, mode: match[1], blob: match[3], path: match[4] };
  });
}
function fingerprint(records) {
  return createHash('sha256').update(records.filter(r => !CONTROLS.includes(r.path)).map(r => r.record).join('\0') + '\0').digest('hex');
}
function controlsEqual(records, trusted) {
  return CONTROLS.every(path => {
    const current = records.find(r => r.path === path), expected = trusted.find(r => r.path === path);
    return current?.mode === '100644' && expected?.mode === '100644' && current.blob === expected.blob;
  });
}
function decide({ scope, event, profile, source, workflow, head, ancestor, digest, controlsMatch }, filtered) {
  if (!['normal', 'web-only'].includes(scope)) throw new Error('Unknown release scope');
  if (!['workflow_run', 'workflow_dispatch'].includes(event)) throw new Error('Unsupported release event');
  if (scope === 'normal') {
    const flags = Object.fromEntries(TARGETS.map(name => [name, event === 'workflow_dispatch' ? 'true' : filtered[name]]));
    if (Object.values(flags).some(value => !['true', 'false'].includes(value))) throw new Error('Invalid path filter output');
    return { scope, ...flags };
  }
  if (event !== 'workflow_run' || !['bridge-spa', 'rsc'].includes(profile)) throw new Error('Web-only requires automatic reviewed B/R release');
  if (![source, workflow, head].every(value => shaPattern.test(value)) || source !== workflow || source !== head) throw new Error('Web-only source/workflow mismatch');
  if (!ancestor || !controlsMatch || !SNAPSHOTS.includes(digest)) throw new Error('Unreviewed web-only release tree');
  return { scope, digest, api: 'false', worker: 'false', migrate: 'false', docs: 'false', web: 'true' };
}
function resolveRelease(options, filtered, cwd = process.cwd()) {
  if (options.scope !== 'web-only') return decide(options, filtered);
  if (![options.source, options.workflow].every(value => shaPattern.test(value))) throw new Error('Invalid immutable source');
  const git = args => execFileSync('git', args, { cwd, maxBuffer: 8 * 1024 * 1024 });
  const head = git(['rev-parse', 'HEAD']).toString().trim();
  const ancestry = spawnSync('git', ['merge-base', '--is-ancestor', BASE, options.source], { cwd, stdio: 'ignore' });
  if (ancestry.status !== 0 && ancestry.status !== 1) throw new Error('Cannot verify release ancestry');
  const records = treeRecords(git(['ls-tree', '-rz', '--full-tree', options.source]));
  const trusted = treeRecords(git(['ls-tree', '-rz', '--full-tree', options.workflow]));
  const controlsMatch = controlsEqual(records, trusted);
  // Reject a dirty control/source checkout; execute precisely the trusted bytes.
  const clean = git(['status', '--porcelain', '--untracked-files=no']).length === 0;
  return decide({ ...options, head, ancestor: ancestry.status === 0, controlsMatch: controlsMatch && clean, digest: fingerprint(records) }, filtered);
}
module.exports = { BASE, CONTROLS, SNAPSHOTS, treeRecords, fingerprint, controlsEqual, decide, resolveRelease };
if (require.main === module) {
  try {
    const result = resolveRelease({ scope: process.env.RELEASE_SCOPE, event: process.env.RELEASE_EVENT,
      profile: process.env.WEB_RELEASE_PROFILE, source: process.env.SOURCE_SHA, workflow: process.env.TRUSTED_WORKFLOW_SHA },
    Object.fromEntries(TARGETS.map(name => [name, process.env[`FILTER_${name.toUpperCase()}`]])));
    appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(result).map(([key, value]) => `${key}=${value}\n`).join(''));
  } catch {
    console.error('Release scope verification failed; no deployment targets admitted.');
    process.exitCode = 1;
  }
}
