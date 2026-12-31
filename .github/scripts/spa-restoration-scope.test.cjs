const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decide, BASE, SECURITY_INPUTS, admittedProtectedChanges } = require('./spa-restoration-scope.cjs');
const normal = { api: 'true', worker: 'true', migrate: 'true', docs: 'true', web: 'true', support_mail: 'true' };
test('initial restore suppresses unrelated release only after unchanged runtime proof', () => {
  const input = { event: 'workflow_run', deploymentBase: BASE, protectedUnchanged: true };
  assert.deepEqual(decide(input, normal), { api: 'false', worker: 'false', migrate: 'false', docs: 'false', web: 'true', support_mail: 'false' });
  assert.throws(() => decide({ ...input, protectedUnchanged: false }, normal), /UNRELATED_RUNTIME_CHANGED/);
  assert.deepEqual(decide({ ...input, deploymentBase: 'later-main' }, normal), normal);
  assert.deepEqual(decide({ ...input, event: 'workflow_dispatch' }, normal), normal);
});
test('only exact reviewed security inputs can accompany Web-only restore', () => {
  const changes = Object.keys(SECURITY_INPUTS);
  const entries = Object.fromEntries(changes.map(name => [name, `100644 blob ${SECURITY_INPUTS[name]}\t${name}`]));
  assert.equal(admittedProtectedChanges([], {}), false);
  assert.equal(admittedProtectedChanges([], entries), true);
  assert.equal(admittedProtectedChanges(changes, entries), true);
  assert.equal(admittedProtectedChanges([...changes, 'apps/worker/worker_python/job.py'], entries), false);
  assert.equal(admittedProtectedChanges(['apps/inference/whisper/server.py'], {}), false);
  for (const name of changes) {
    assert.equal(admittedProtectedChanges(changes, { ...entries, [name]: entries[name].replace('100644', '120000') }), false);
    assert.equal(admittedProtectedChanges(changes, { ...entries, [name]: entries[name].replace(SECURITY_INPUTS[name], '0'.repeat(40)) }), false);
  }
  assert.equal(admittedProtectedChanges(["apps/api/scripts/acceptance/unreviewed.mjs"], {}), false);
  assert.equal(admittedProtectedChanges(["apps/api/scripts/db-migrate.sh"], {}), false);
  const removed = { ...entries };
  delete removed["apps/api/scripts/acceptance/cloudflare-token.mjs"];
  assert.equal(admittedProtectedChanges(changes.filter(name => name !== "apps/api/scripts/acceptance/cloudflare-token.mjs"), removed), false);
  const admitted = admittedProtectedChanges(changes, entries);
  assert.deepEqual(decide({ event: 'workflow_run', deploymentBase: BASE, protectedUnchanged: admitted }, normal),
    { api: 'false', worker: 'false', migrate: 'false', docs: 'false', web: 'true', support_mail: 'false' });
});

test("a later main commit still suppresses DB work before first SPA deployment", () => {
  assert.equal(decide({ event: "workflow_run", deploymentBase: BASE, protectedUnchanged: true }, normal).migrate, "false");
  assert.throws(() => decide({ event: "workflow_run", deploymentBase: BASE, protectedUnchanged: false }, normal), /UNRELATED_RUNTIME_CHANGED/);
});

test("CLI requires an existing ancestor deployment commit", () => {
  const { mkdtempSync, readFileSync, rmSync } = require("node:fs");
  const { tmpdir } = require("node:os");
  const { join } = require("node:path");
  const { execFileSync, spawnSync } = require("node:child_process");
  const dir = mkdtempSync(join(tmpdir(), "spa-base-"));
  const git = args => execFileSync("git", args, { encoding: "utf8" }).trim();
  const env = { ...process.env, RELEASE_EVENT: "workflow_run", GITHUB_OUTPUT: join(dir, "output") };
  for (const key of ["API", "WORKER", "MIGRATE", "DOCS", "WEB", "SUPPORT_MAIL"]) env["FILTER_" + key] = "true";
  const run = base => spawnSync(process.execPath, [require.resolve("./spa-restoration-scope.cjs")], { env: { ...env, DEPLOYMENT_BASE: base }, encoding: "utf8" });
  try {
    const ancestor = git(["rev-parse", "HEAD"]);
    assert.equal(run(ancestor).status, 0);
    assert.match(readFileSync(env.GITHUB_OUTPUT, "utf8"), /migrate=true/);
    const unrelated = execFileSync("git", ["commit-tree", git(["rev-parse", "HEAD^{tree}"])], { input: "Unrelated test root\n", encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "SPA scope fixture", GIT_AUTHOR_EMAIL: "spa-fixture@example.invalid", GIT_COMMITTER_NAME: "SPA scope fixture", GIT_COMMITTER_EMAIL: "spa-fixture@example.invalid" } }).trim();
    for (const base of ["1".repeat(40), unrelated]) {
      const result = run(base);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /INVALID_DEPLOYMENT_BASE_ANCESTRY/);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
