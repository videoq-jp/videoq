'use strict';

// Read-only selection. Callers download the returned immutable IDs through the
// pinned artifact action; this module never downloads or executes payloads.
const REPO_ID = 1083911938;
const REPO = 'videoq-jp/videoq';
const components = ['api', 'worker', 'web', 'transcription-gateway'];
function fail() { throw new Error('Unverified on-prem transfer artifact'); }
function requests(kind, component, arch, sha) {
  if (kind === 'build' && components.includes(component) && ['amd64','arm64'].includes(arch))
    return [{job:`build (${component}, ${arch})`, name:a=>`build-${component}-${arch}-${sha}-attempt-${a}`}];
  if (kind === 'chart') return [{job:'chart', name:a=>`chart-${sha}-attempt-${a}`}];
  fail();
}
function select({run, runId, attempt, sha, artifacts, jobs, kind, component, arch, now=Date.now()}) {
  if (!Number.isSafeInteger(runId) || runId < 1 || !Number.isSafeInteger(attempt) || attempt < 1 ||
      !/^[a-f0-9]{40}$/.test(sha) || run.id !== runId || run.run_attempt !== attempt ||
      run.head_sha !== sha || run.head_branch !== 'main' || run.path !== '.github/workflows/onprem-release.yml' ||
      run.repository?.full_name !== REPO || run.head_repository?.full_name !== REPO ||
      run.repository?.id !== REPO_ID || run.head_repository?.id !== REPO_ID ||
      !['workflow_run','workflow_dispatch'].includes(run.event) || !Number.isFinite(now) ||
      !Array.isArray(artifacts) || !Array.isArray(jobs)) fail();
  return requests(kind,component,arch,sha).map(request=>{
    const executions = jobs.filter(j=>j.name === request.job);
    if (!executions.length || executions.some(j=>!Number.isSafeInteger(j.run_attempt) || j.run_attempt < 1 || j.run_attempt > attempt)) fail();
    const latest = Math.max(...executions.map(j=>j.run_attempt));
    const producers = executions.filter(j=>j.run_attempt === latest);
    if (producers.length !== 1) fail();
    const job = producers[0];
    const start=Date.parse(job.started_at), end=Date.parse(job.completed_at);
    if (!Number.isSafeInteger(job.id) || job.id < 1 || job.run_id !== runId || job.head_sha !== sha || job.status !== 'completed' || job.conclusion !== 'success' ||
        !Number.isFinite(start) || !Number.isFinite(end) || end < start || end > now) fail();
    const matches=artifacts.filter(a=>a.name === request.name(latest));
    if (matches.length !== 1) fail();
    const artifact=matches[0], created=Date.parse(artifact.created_at), expires=Date.parse(artifact.expires_at);
    if (!Number.isSafeInteger(artifact.id) || artifact.id < 1 || artifact.expired !== false ||
        artifact.workflow_run?.id !== runId || artifact.workflow_run?.head_sha !== sha ||
        artifact.workflow_run?.repository_id !== REPO_ID || artifact.workflow_run?.head_repository_id !== REPO_ID ||
        artifact.workflow_run?.head_branch !== 'main' ||
        !/^sha256:[a-f0-9]{64}$/.test(artifact.digest || '') ||
        !Number.isFinite(created) || created < start || created > end ||
        !Number.isFinite(expires) || expires <= now) fail();
    return {id:artifact.id,name:artifact.name,digest:artifact.digest,producerJobId:job.id,producerAttempt:latest};
  });
}
async function resolveTransfers({github,context,attempt}) {
  // Only the pre-publication build/chart boundary is recoverable here. Later
  // publication stages keep their existing current-attempt-only contract.
  if (`${context.repo.owner}/${context.repo.repo}` !== REPO || !Number.isSafeInteger(attempt) || attempt < 1 || attempt > 20) fail();
  const runId=context.runId;
  const {data:run}=await github.rest.actions.getWorkflowRun({...context.repo,run_id:runId});
  const artifacts=await github.paginate(github.rest.actions.listWorkflowRunArtifacts,{...context.repo,run_id:runId,per_page:100});
  const jobs=[];
  for (let n=1;n<=attempt;n++) jobs.push(...await github.paginate(github.rest.actions.listJobsForWorkflowRunAttempt,
    {...context.repo,run_id:runId,attempt_number:n,per_page:100}));
  const common={run,runId,attempt,sha:context.sha,artifacts,jobs};
  const builds={};
  for (const component of components) for (const arch of ['amd64','arm64'])
    builds[`${component}-${arch}`]=select({...common,kind:'build',component,arch})[0];
  return {builds,chart:select({...common,kind:'chart'})[0]};
}
module.exports={select,resolveTransfers};
