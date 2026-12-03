const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decide, BASE, SECURITY_INPUTS, admittedProtectedChanges } = require('./spa-restoration-scope.cjs');
const normal = { api: 'true', worker: 'true', migrate: 'true', docs: 'true', web: 'true' };
test('initial restore suppresses unrelated release only after unchanged runtime proof', () => {
  const input = { event: 'workflow_run', deploymentBase: BASE, protectedUnchanged: true };
  assert.deepEqual(decide(input, normal), { api: 'false', worker: 'false', migrate: 'false', docs: 'false', web: 'true' });
  assert.throws(() => decide({ ...input, protectedUnchanged: false }, normal), /UNRELATED_RUNTIME_CHANGED/);
  assert.deepEqual(decide({ ...input, deploymentBase: 'later-main' }, normal), normal);
  assert.deepEqual(decide({ ...input, event: 'workflow_dispatch' }, normal), normal);
});
test('only exact reviewed security inputs can accompany Web-only restore', () => {
  const changes = Object.keys(SECURITY_INPUTS);
  const entries = Object.fromEntries(changes.map(name => [name, `100644 blob ${SECURITY_INPUTS[name]}\t${name}`]));
  assert.equal(admittedProtectedChanges([], {}), true);
  assert.equal(admittedProtectedChanges(changes, entries), true);
  assert.equal(admittedProtectedChanges([...changes, 'apps/worker/worker_python/job.py'], entries), false);
  assert.equal(admittedProtectedChanges(['apps/inference/whisper/server.py'], {}), false);
  for (const name of changes) {
    assert.equal(admittedProtectedChanges(changes, { ...entries, [name]: entries[name].replace('100644', '120000') }), false);
    assert.equal(admittedProtectedChanges(changes, { ...entries, [name]: entries[name].replace(SECURITY_INPUTS[name], '0'.repeat(40)) }), false);
  }
  const admitted = admittedProtectedChanges(changes, entries);
  assert.deepEqual(decide({ event: 'workflow_run', deploymentBase: BASE, protectedUnchanged: admitted }, normal),
    { api: 'false', worker: 'false', migrate: 'false', docs: 'false', web: 'true' });
});

test("a later main commit still suppresses DB work before first SPA deployment", () => {
  assert.equal(decide({ event: "workflow_run", deploymentBase: BASE, protectedUnchanged: true }, normal).migrate, "false");
  assert.throws(() => decide({ event: "workflow_run", deploymentBase: BASE, protectedUnchanged: false }, normal), /UNRELATED_RUNTIME_CHANGED/);
});
