// Release policy is reviewed in the immutable workflow revision, never an input.
const { createHash } = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const { appendFileSync, readFileSync, lstatSync } = require('node:fs');
const { join } = require('node:path');

const BASE = 'da454bd64abc4e21961570275e7a5ecce5d76f27';
const CONTROLS = Object.freeze([
  '.github/workflows/cd.yml',
  '.github/scripts/web-only-release.cjs',
  '.github/scripts/web-only-release.test.cjs',
  '.github/scripts/onprem-release-needed.cjs',
  '.github/scripts/onprem-release-needed.test.cjs',
  '.github/workflows/onprem-release.yml',
]);
const SNAPSHOTS = Object.freeze([
  // Reviewed B/R plus test-only 2c852170, rebound to approved dependency main.
  // Full non-control trees; all six control files remain exact trusted blobs.
  '0046c7160e6befb0e498625e98622274fe0406914d65ef4d78de7b2d9030fa57',
  '5ef6ab746adc0e08304905f562039f050c4e727f138c98a67137c168599f3fbc',
]);
const TARGETS = Object.freeze(['api', 'worker', 'migrate', 'docs', 'web']);
const shaPattern = /^[a-f0-9]{40}$/;

function parseSourcePolicy(text) {
  // This is a deliberately finite trusted workflow schema, not a YAML parser.
  // Expressions, duplicate blocks/keys and future syntax need explicit review.
  const blocks = [...text.matchAll(/^env:\n((?:[ \t].*\n|\n)*)/gm)];
  if (blocks.length !== 1) throw new Error('Missing or ambiguous trusted release policy');
  const values = (name, pattern) => {
    const lines = blocks[0][1].split('\n').filter(line => line.includes(name));
    if (lines.length !== 1) throw new Error('Missing or duplicate trusted release policy field');
    const match = new RegExp(`^  ${name}: (${pattern})$`).exec(lines[0]);
    if (!match) throw new Error('Unsupported trusted release policy syntax');
    return match[1];
  };
  const scope = values('RELEASE_SCOPE', 'normal|web-only');
  const profile = values('WEB_RELEASE_PROFILE', 'bridge-spa|rsc|recovery-spa');
  if (scope === 'web-only' && !['bridge-spa', 'rsc'].includes(profile)) throw new Error('Unreviewed web-only profile');
  return { scope, profile };
}
function readSourcePolicy(cwd = process.cwd()) {
  const relative = '.github/workflows/cd.yml';
  const stat = lstatSync(join(cwd, relative));
  if (!stat.isFile() || (stat.mode & 0o111)) throw new Error('Trusted release policy must be a regular nonexecutable file');
  const committed = execFileSync('git', ['show', `HEAD:${relative}`], { cwd });
  const actual = readFileSync(join(cwd, relative));
  if (!actual.equals(committed)) throw new Error('Dirty trusted release policy');
  return parseSourcePolicy(actual.toString('utf8'));
}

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
function resolveConfiguredRelease(options, filtered, cwd = process.cwd()) {
  const policy = readSourcePolicy(cwd);
  if ((options.scope !== undefined && options.scope !== policy.scope) ||
      (options.profile !== undefined && options.profile !== policy.profile)) throw new Error('Trusted release policy mismatch');
  return resolveRelease({ ...options, ...policy }, filtered, cwd);
}
module.exports = { BASE, CONTROLS, SNAPSHOTS, treeRecords, fingerprint, controlsEqual, decide, resolveRelease,
  parseSourcePolicy, readSourcePolicy, resolveConfiguredRelease };
if (require.main === module) {
  try {
    const result = resolveConfiguredRelease({ scope: process.env.RELEASE_SCOPE, event: process.env.RELEASE_EVENT,
      profile: process.env.WEB_RELEASE_PROFILE, source: process.env.SOURCE_SHA, workflow: process.env.TRUSTED_WORKFLOW_SHA },
    Object.fromEntries(TARGETS.map(name => [name, process.env[`FILTER_${name.toUpperCase()}`]])));
    appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(result).map(([key, value]) => `${key}=${value}\n`).join(''));
  } catch {
    console.error('Release scope verification failed; no deployment targets admitted.');
    process.exitCode = 1;
  }
}
