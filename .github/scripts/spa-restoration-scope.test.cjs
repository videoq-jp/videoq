const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decide, BASE } = require('./spa-restoration-scope.cjs');
const normal = { api: 'true', worker: 'true', migrate: 'true', docs: 'true', web: 'true' };
test('initial restore suppresses unrelated release only after unchanged runtime proof', () => {
  const input = { event: 'workflow_run', firstParent: BASE, protectedUnchanged: true };
  assert.deepEqual(decide(input, normal), { api: 'false', worker: 'false', migrate: 'false', docs: 'false', web: 'true' });
  assert.throws(() => decide({ ...input, protectedUnchanged: false }, normal), /UNRELATED_RUNTIME_CHANGED/);
  assert.deepEqual(decide({ ...input, firstParent: 'later-main' }, normal), normal);
  assert.deepEqual(decide({ ...input, event: 'workflow_dispatch' }, normal), normal);
});
