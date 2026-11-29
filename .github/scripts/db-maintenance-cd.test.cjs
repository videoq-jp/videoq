const {test} = require('node:test');
const assert = require('node:assert/strict');
const {relevant, selected} = require('./db-maintenance-cd.cjs');
test('deployment includes runtime, locked dependencies, operations fixtures and orchestration changes', () => {
  for (const path of ['infra/db-maintenance/runtime/broker.cjs','infra/db-maintenance/runtime/package-lock.json',
    'infra/db-maintenance/state-machine.cjs','.github/scripts/canonical-background-maintenance.cjs','.github/scripts/protect-api-deployment.cjs','.github/scripts/migration-backend.cjs','.github/scripts/neon-admin.cjs','.github/scripts/backup-archive.mjs','.github/scripts/backup-download.mjs',
    'infra/db-maintenance/build_bundle.py','infra/db-maintenance/deploy.py','infra/db-maintenance/fetch_migration.py',
    '.github/scripts/embedding-release-preflight.cjs',
    '.github/operations-tools/package-lock.json','.github/operations-tools/Dockerfile',
    '.github/scripts/cutover-postgres-fence.mjs','.github/operations-tools/fixtures/smoke.mp4','apps/demo-video/public/lessons/math.mp4',
    'apps/api/scripts/d1-production-recovery.ts','apps/api/scripts/migrations/d1/recovery-authorization.ts',
    'apps/api/scripts/migrations/d1/postwrite-recovery.ts','apps/api/scripts/migrations/d1/fenced-postgres-transaction.ts',
    '.github/scripts/operations-magic-link.cjs','infra/sql/operations-auth.sql','.github/scripts/apply-operations-auth.cjs','apps/api/scripts/migrations/d1/recover-visual-artifacts.ts','apps/api/scripts/migrations/d1/visual-artifacts.ts','apps/api/src/shared/media-path.ts','apps/api/src/domain/media/media-path.ts']) assert.equal(relevant(path),true,path);
  for (const path of ['apps/web/src/App.tsx','infra/db-maintenance/README.md','docs/guides/testing.md',
    'infra/db-maintenance/terraform/main.tf','infra/db-maintenance/terraform/tests/boundaries.tftest.hcl',
    '.github/operations-tools/fixtures/README.md']) assert.equal(relevant(path),false,path);
});
test('compare from the last successful CD rather than a failed or superseded commit', async () => {
  const previous = 'a'.repeat(40), sha = 'b'.repeat(40);
  const github = {rest:{actions:{listWorkflowRuns:async()=>({data:{workflow_runs:[
    {id:3,conclusion:'failure',head_branch:'main',head_sha:'c'.repeat(40)},
    {id:2,conclusion:'success',head_branch:'main',head_sha:previous},
  ]}})}}};
  const git = args => {assert.deepEqual(args,['diff','--name-only',previous,sha]);return '.github/scripts/neon-admin.cjs\nREADME.md';};
  assert.equal(await selected({github,context:{repo:{},sha,runId:4},git}),true);
});
