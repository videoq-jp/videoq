// Called only after successful push CI and current canonical-main validation.
const {execFileSync} = require('node:child_process');
function relevant(path) {
  if (['.github/scripts/cutover-internal-auth.cjs','.github/scripts/cutover-final-context.cjs'].includes(path)) return true;
  if (['.github/scripts/cutover-postwrite-recovery.mjs','.github/scripts/cutover-recovery-child.cjs','.github/scripts/cutover-recovery-snapshot.cjs','apps/api/scripts/migrations/d1/write-fence.ts'].includes(path)) return true;
  if (path.startsWith('infra/db-maintenance/runtime/')) return !path.endsWith('.md');
  if (['build_bundle.py','deploy.py','fetch_migration.py','state-machine.cjs','operator-package.json']
    .some(name => path === 'infra/db-maintenance/' + name)) return true;
  // Infrastructure plans/tests do not change the versioned operator bundle.
  // Keep artifact inputs explicit, matching build_bundle.py's public allowlist.
  if (['package.json','package-lock.json','Dockerfile','fixtures/smoke.mp4']
    .some(name => path === '.github/operations-tools/' + name)) return true;
  if (path.startsWith('apps/demo-video/public/lessons/')) return true;
  if (path === 'apps/demo-video/content/course.json' || ['infra/sql/neon-security.sql','infra/sql/operations-auth.sql','.github/scripts/apply-operations-auth.cjs'].includes(path)) return true;
  if (['.github/scripts/aws-canonical-migration.cjs','.github/scripts/owned-d1-migration.cjs','.github/scripts/migration-backend.cjs','.github/scripts/protect-api-deployment.cjs',
    '.github/scripts/background-migration-fence.cjs','.github/scripts/background-queue-admission.cjs','.github/scripts/background-workflow-admission.cjs','.github/scripts/background-maintenance.cjs',
    '.github/scripts/background-maintenance-store.cjs','.github/scripts/background-maintenance-transport.cjs','.github/scripts/canonical-background-maintenance.cjs'].includes(path)) return true;
  if (['.github/scripts/cutover-api-traffic.cjs','.github/scripts/cutover-owned-api-traffic.cjs', '.github/scripts/embedding-release-preflight.cjs'].includes(path)) return true;
  if (path === '.github/scripts/cutover-consumer-control.cjs') return true;
  if (path === '.github/scripts/cutover-consumer-prepare.cjs') return true;
  if (path === '.github/scripts/cutover-sqs-consumers.cjs') return true;
  if (['.github/scripts/cutover-deployment-freeze.cjs','.github/scripts/cutover-owned-deployment-freeze.cjs'].includes(path)) return true;
  if (['.github/scripts/cutover-postgres-activity.mjs','.github/scripts/cutover-postgres-fence.mjs'].includes(path)) return true;
  if (path === '.github/scripts/neon-fence-audit.mjs') return true;
  if (['.github/scripts/d1-resource-smoke-guard.cjs','.github/scripts/d1-resource-journal.cjs'].includes(path)) return true;
  if (['.github/scripts/operations-magic-link.cjs','.github/scripts/production-smoke-store.cjs','.github/scripts/aws-production-smoke.cjs','.github/scripts/owned-production-smoke.cjs','.github/scripts/production-smoke-result.cjs'].includes(path)) return true;
  if (['.github/scripts/backup-archive.mjs','.github/scripts/backup-download.mjs'].includes(path)) return true;
  if (['.github/scripts/backup-d1-export.mts','.github/scripts/backup-d1-run.mjs'].includes(path)) return true;
  if (['scripts/d1-postgres-login-fence.ts','scripts/migrations/d1/postgres-login-fence.ts','scripts/migrations/d1/postgres-cutover-activity.ts','scripts/d1-migration-manifest.ts','scripts/d1-export.ts','scripts/d1-preserve-legacy.ts',
    'scripts/d1-production-recovery.ts','scripts/migrations/d1/recovery-authorization.ts',
    'scripts/migrations/d1/postwrite-recovery.ts','scripts/migrations/d1/fenced-postgres-transaction.ts',
    'scripts/migrations/d1/recover-visual-artifacts.ts','scripts/migrations/d1/visual-artifacts.ts','src/shared/media-path.ts','src/domain/media/media-path.ts',
    'scripts/migrations/d1/preserved-tables.ts','scripts/migrations/d1/verified-postgres-source.ts','scripts/migrations/d1/private-input.ts','scripts/migrations/d1/export.ts','scripts/migrations/d1/manifest.ts',
    'scripts/migrations/d1/archive-format.ts','scripts/migrations/d1/sequence-format.ts','scripts/migrations/d1/verify-archive.ts',
    'src/persistence/postgres/read-snapshot.ts'].some(name=>path==='apps/api/'+name)) return true;
  if (/^apps\/api\/drizzle(?:-d1)?\/meta\/(?:_journal|\d{4}_snapshot)\.json$/.test(path)) return true;
  if (['.github/workflows/db-maintenance-cd.yml', '.github/actions/aws-db-invocation/action.yml',
    '.github/scripts/run-aws-db.py', '.github/scripts/db-maintenance-cd.cjs'].includes(path)) return true;
  return /^\.github\/scripts\/(neon-(admin|policy)\.cjs|neon-profiles\.json|with-neon-credentials\.py|production-(smoke\.mjs|smoke-policy\.cjs|stream-proof\.cjs)|backup-restore\.mjs|provision-public-demo\.mjs|public-demo-policy\.cjs)$/.test(path);
}
async function selected({github, context, git = args => execFileSync('git', args, {encoding:'utf8'}).trim()}) {
  const {data} = await github.rest.actions.listWorkflowRuns({...context.repo,
    workflow_id:'db-maintenance-cd.yml',branch:'main',status:'completed',per_page:100});
  const previous = data.workflow_runs.find(run => run.conclusion === 'success' &&
    run.head_branch === 'main' && run.id !== context.runId);
  if (!previous) return true;
  if (!/^[a-f0-9]{40}$/.test(previous.head_sha)) throw new Error('INVALID_PREVIOUS_DEPLOYMENT');
  return git(['diff','--name-only',previous.head_sha,context.sha]).split('\n').some(relevant);
}
module.exports = {relevant, selected};
