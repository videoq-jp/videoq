const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync, mkdirSync, symlinkSync, unlinkSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { runInNewContext } = require('node:vm');
const { CONTROLS, SNAPSHOTS, treeRecords, fingerprint, controlsEqual, decide, parseSourcePolicy, readSourcePolicy } = require('./web-only-release.cjs');
const sha = 'a'.repeat(40), blob = 'b'.repeat(40);
const approved = { scope: 'web-only', event: 'workflow_run', profile: 'bridge-spa', source: sha, workflow: sha, head: sha,
  ancestor: true, controlsMatch: true, digest: SNAPSHOTS[0] };
const full = { api: 'true', worker: 'true', migrate: 'true', docs: 'true', web: 'true' };
const entry = (path, mode = '100644', hash = blob) => ({ path, mode, blob: hash, record: `${mode} blob ${hash}\t${path}` });

test('both release paths use finite literal source policy and reject ambiguous syntax', () => {
  const policy = 'env:\n  RELEASE_SCOPE: web-only\n  WEB_RELEASE_PROFILE: bridge-spa\njobs:\n';
  assert.deepEqual(parseSourcePolicy(policy), {scope:'web-only',profile:'bridge-spa'});
  assert.deepEqual(parseSourcePolicy(policy.replace('web-only','normal')), {scope:'normal',profile:'bridge-spa'});
  for (const text of [policy.replace('web-only','unknown'), policy.replace('bridge-spa','recovery-spa'),
    policy.replace('web-only', '${{ inputs.scope }}'), policy.replace('  RELEASE_SCOPE:', '  "RELEASE_SCOPE":'),
    policy.replace('jobs:', '  RELEASE_SCOPE: normal\njobs:'), policy+'env:\n  RELEASE_SCOPE: normal\n',
    'env: {RELEASE_SCOPE: web-only, WEB_RELEASE_PROFILE: rsc}\n']) assert.throws(() => parseSourcePolicy(text));
});

test('source policy rejects working edits and symlinks before scope admission', () => {
  const root = mkdtempSync(join(tmpdir(), 'videoq-policy-proof-'));
  try {
    const git = args => execFileSync('git', args, {cwd:root});
    git(['init','-q']); git(['config','user.email','fixture@example.invalid']); git(['config','user.name','Fixture']);
    const directory = join(root,'.github/workflows');mkdirSync(directory,{recursive:true});
    const file = join(directory,'cd.yml'), text = 'env:\n  RELEASE_SCOPE: normal\n  WEB_RELEASE_PROFILE: rsc\n';
    writeFileSync(file,text);git(['add','.']);git(['commit','-qm','trusted policy']);
    assert.equal(readSourcePolicy(root).scope,'normal');
    writeFileSync(file,text.replace('normal','web-only'));assert.throws(() => readSourcePolicy(root),/Dirty/);
    const target=join(root,'other');writeFileSync(target,text);unlinkSync(file);symlinkSync(target,file);
    assert.throws(() => readSourcePolicy(root),/regular/);
  } finally {rmSync(root,{recursive:true,force:true});}
});

test('reviewed B/R snapshots alone admit web and suppress every other target', () => {
  for (const digest of SNAPSHOTS) for (const profile of ['bridge-spa', 'rsc']) {
    assert.deepEqual(decide({ ...approved, digest, profile }, full), {
      scope: 'web-only', digest, web: 'true', api: 'false', worker: 'false', migrate: 'false', docs: 'false',
    });
  }
});
for (const [name, change] of Object.entries({
  unknownScope: { scope: 'web' }, missingScope: { scope: undefined }, manual: { event: 'workflow_dispatch' },
  pullRequest: { event: 'pull_request' }, Q: { profile: 'recovery-spa' }, missingProfile: { profile: undefined },
  staleWorkflow: { workflow: 'b'.repeat(40) }, staleCheckout: { head: 'c'.repeat(40) }, malformedSHA: { source: 'main' },
  unrelatedBase: { ancestor: false }, unknownDiff: { digest: '0'.repeat(64) }, missingControls: { controlsMatch: false },
})) test(`fails closed for ${name}`, () => assert.throws(() => decide({ ...approved, ...change }, full)));

test('normal release retains path filters and manual all-target semantics', () => {
  const filtered = { ...full, migrate: 'false', docs: 'false' };
  assert.deepEqual(decide({ scope: 'normal', event: 'workflow_run' }, filtered), { scope: 'normal', ...filtered });
  assert.deepEqual(decide({ scope: 'normal', event: 'workflow_dispatch' }, {}), { scope: 'normal', ...full });
  assert.throws(() => decide({ scope: 'normal', event: 'workflow_run' }, { ...full, api: 'yes' }));
});

test('control omissions require every exact regular blob, not names alone', () => {
  const records = CONTROLS.map(path => entry(path));
  assert.equal(controlsEqual(records, records), true);
  assert.equal(controlsEqual(records.slice(1), records), false);
  assert.equal(controlsEqual([entry(CONTROLS[0], '120000'), ...records.slice(1)], records), false);
  assert.equal(controlsEqual([entry(CONTROLS[0], '100644', sha), ...records.slice(1)], records), false);
  assert.equal(fingerprint(records), fingerprint(records.map(r => entry(r.path, '100644', sha))));
  assert.notEqual(fingerprint([...records, entry('apps/api/unknown.ts')]), fingerprint(records));
});

test('fingerprint consumes real committed path/mode/blob bytes including deletions and renames', () => {
  const root = mkdtempSync(join(tmpdir(), 'videoq-tree-proof-'));
  try {
    const git = args => execFileSync('git', args, { cwd: root });
    git(['init', '-q']); git(['config', 'user.email', 'fixture@example.invalid']); git(['config', 'user.name', 'Fixture']);
    writeFileSync(join(root, 'public.txt'), 'one'); git(['add', '.']); git(['commit', '-qm', 'fixture']);
    const first = fingerprint(treeRecords(git(['ls-tree', '-rz', '--full-tree', 'HEAD'])));
    writeFileSync(join(root, 'public.txt'), 'two'); git(['add', '.']); git(['commit', '-qm', 'changed blob']);
    const changed = fingerprint(treeRecords(git(['ls-tree', '-rz', '--full-tree', 'HEAD'])));
    assert.notEqual(first, changed);
    git(['mv', 'public.txt', 'renamed.txt']); git(['commit', '-qm', 'renamed']);
    const renamed = fingerprint(treeRecords(git(['ls-tree', '-rz', '--full-tree', 'HEAD'])));
    assert.notEqual(changed, renamed);
    git(['rm', 'renamed.txt']); git(['commit', '-qm', 'deleted']);
    assert.notEqual(renamed, fingerprint(treeRecords(git(['ls-tree', '-rz', '--full-tree', 'HEAD']))));
    const gitlink = treeRecords(Buffer.from(`160000 commit ${sha}\tsubmodule\0`));
    assert.equal(gitlink[0].blob, sha);
    assert.notEqual(fingerprint(gitlink), fingerprint(treeRecords(Buffer.from(`160000 commit ${blob}\tsubmodule\0`))));
    assert.throws(() => treeRecords(Buffer.from(`160000 blob ${sha}\tsubmodule\0`)));
    assert.throws(() => treeRecords(Buffer.from(`100644 commit ${sha}\tfile\0`)));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('CLI rejection emits no target outputs and never invokes a release command', () => {
  const root = mkdtempSync(join(tmpdir(), 'videoq-scope-output-')), output = join(root, 'output');
  try {
    const result = spawnSync(process.execPath, [join(__dirname, 'web-only-release.cjs')], {
      env: { ...process.env, RELEASE_SCOPE: 'invalid', RELEASE_EVENT: 'workflow_run', GITHUB_OUTPUT: output }, encoding: 'utf8',
    });
    assert.equal(result.status, 1); assert.equal(result.stdout, ''); assert.equal(existsSync(output), false);
    assert.match(result.stderr, /^Release scope verification failed/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

const workflow = readFileSync(join(__dirname, '../workflows/cd.yml'), 'utf8');
function job(name) {
  const body = workflow.match(new RegExp(String.raw`^  ${name}:\n([\s\S]*?)(?=^  [\w-]+:|$(?![\s\S]))`, 'm'))?.[1];
  assert.ok(body, name);
  const condition = body.match(/^    if: \|\n((?:      .+\n)+)/m)?.[1].trim() ?? body.match(/^    if: (.+)$/m)?.[1];
  assert.ok(condition, name);
  return { body, condition };
}
function admitted(name, outputs, overrides = {}) {
  const needs = Object.fromEntries(['changes', 'application-build', 'api-deploy', 'db-migrate', 'worker-build', 'web-deploy'].map(key => [key, { result: 'success', outputs }]));
  for (const [key, result] of Object.entries(overrides)) needs[key].result = result;
  const expression = job(name).condition.replace(/needs\.([\w-]+)\.(?:outputs\.([\w]+)|(result))/g,
    (_, key, output) => JSON.stringify(output ? needs[key].outputs[output] : needs[key].result));
  return runInNewContext(expression, { always: () => true }, { timeout: 100 });
}
test('actual workflow makes nonweb jobs unreachable even with contradictory true flags', () => {
  for (const name of ['db-migrate', 'api-deploy', 'docs-deploy', 'worker-build', 'worker-deploy']) {
    assert.equal(admitted(name, { scope: 'web-only', ...full }), false, name);
    assert.equal(admitted(name, { scope: 'normal', ...full }), true, name);
  }
  const flags = decide(approved, full);
  assert.equal(admitted('web-deploy', flags, { 'api-deploy': 'skipped', 'db-migrate': 'skipped' }), true);
  assert.equal(admitted('web-deploy', { scope: 'normal', ...full }, { 'api-deploy': 'failure' }), false);
});
test('workflow uses immutable verified source, static scope and unchanged writer/guard', () => {
  assert.match(workflow, /RELEASE_SCOPE: web-only/);
  assert.match(workflow, /SOURCE_SHA: \$\{\{ steps.validate.outputs.sha \}\}/);
  assert.match(workflow, /TRUSTED_WORKFLOW_SHA: \$\{\{ github.workflow_sha \}\}/);
  assert.match(workflow, /run: node .github\/scripts\/web-only-release.cjs/);
  assert.match(workflow, /group: cd-production\n  cancel-in-progress: false/);
  assert.match(job('web-deploy').body, /terraform-cloudflare-release.cjs web deployment.json/);
  assert.match(workflow, /const validate = require\('\.\/\.github\/scripts\/validate-deployment.cjs'\)/);
  assert.doesNotMatch(workflow, /inputs\.release|inputs\.scope|pull_request_target/);
});
