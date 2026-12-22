'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {select}=require('./onprem-transfer-artifacts.cjs');
const sha='a'.repeat(40), now=Date.parse('2026-12-02T00:00:00Z');
function fixture() {
  return {run:{id:7,run_attempt:2,head_sha:sha,head_branch:'main',path:'.github/workflows/onprem-release.yml',
    repository:{id:1083911938,full_name:'videoq-jp/videoq'},head_repository:{id:1083911938,full_name:'videoq-jp/videoq'},event:'workflow_run'},
  runId:7,attempt:2,sha,now,kind:'build',component:'api',arch:'amd64',
  jobs:[{id:11,run_id:7,run_attempt:1,head_sha:sha,name:'build (api, amd64)',status:'completed',conclusion:'success',started_at:'2026-12-01T00:00:00Z',completed_at:'2026-12-01T01:00:00Z'}],
  artifacts:[{id:13,name:`build-api-amd64-${sha}-attempt-1`,expired:false,digest:'sha256:'+'b'.repeat(64),
    created_at:'2026-12-01T00:59:00Z',expires_at:'2026-12-03T00:00:00Z',workflow_run:{id:7,repository_id:1083911938,head_repository_id:1083911938,head_sha:sha,head_branch:'main'}}]};
}
test('same run/source successful earlier attempt selects immutable artifact ID',()=>{
  assert.equal(select(fixture())[0].id,13);
});
const cases={
  'other repository ID':x=>x.artifacts[0].workflow_run.repository_id=8,
  'other run':x=>x.artifacts[0].workflow_run.id=8,
  'other source':x=>x.artifacts[0].workflow_run.head_sha='c'.repeat(40),
  'fork run':x=>x.run.head_repository.full_name='fork/videoq',
  'expired':x=>x.artifacts[0].expires_at='2026-12-01T23:59:59Z',
  'server expired':x=>x.artifacts[0].expired=true,
  'ambiguous artifact':x=>x.artifacts.push({...x.artifacts[0],id:14}),
  'failed producer':x=>x.jobs[0].conclusion='failure',
  'newer failed producer forbids fallback':x=>x.jobs.push({...x.jobs[0],id:12,run_attempt:2,conclusion:'failure'}),
  'duplicate producer':x=>x.jobs.push({...x.jobs[0],id:12}),
  'other job source':x=>x.jobs[0].head_sha='c'.repeat(40),
  'other job run':x=>x.jobs[0].run_id=8,
  'unknown producer':x=>x.jobs[0].name='unknown',
  'future attempt':x=>x.jobs[0].run_attempt=3,
  'artifact outside producer window':x=>x.artifacts[0].created_at='2026-12-01T02:00:00Z',
  'missing digest':x=>delete x.artifacts[0].digest,
  'wrong arch':x=>x.arch='arm',
  'run attempt drift':x=>x.run.run_attempt=3,
  'wrong workflow':x=>x.run.path='.github/workflows/ci.yml',
};
for (const [name,change] of Object.entries(cases)) test(`reject ${name}`,()=>{
  const f=fixture();change(f);assert.throws(()=>select(f),/Unverified/);
});
test('new successful producer requires its own attempt artifact; no older fallback',()=>{
  const f=fixture(); f.jobs.push({...f.jobs[0],id:12,run_attempt:2});
  assert.throws(()=>select(f),/Unverified/);
  f.artifacts.push({...f.artifacts[0],id:14,name:`build-api-amd64-${sha}-attempt-2`});
  assert.equal(select(f)[0].id,14);
});
test('resolver admits a mixed successful build/chart attempt set from the same run',async()=>{
  const f=fixture(), jobs=[], artifacts=[];
  let id=100;
  for (const component of ['api','worker','web','transcription-gateway']) for (const arch of ['amd64','arm64']) {
    const attempt=component==='transcription-gateway'?2:1;
    jobs.push({...f.jobs[0],id:id++,name:`build (${component}, ${arch})`,run_attempt:attempt});
    artifacts.push({...f.artifacts[0],id:id++,name:`build-${component}-${arch}-${sha}-attempt-${attempt}`});
  }
  jobs.push({...f.jobs[0],id:id++,name:'chart'});
  artifacts.push({...f.artifacts[0],id:id++,name:`chart-${sha}-attempt-1`});
  // Use a future expiry for this adapter test, whose clock is real.
  for (const a of artifacts) a.expires_at='2099-01-01T00:00:00Z';
  const run=()=>{}, listArtifacts=()=>{}, listJobs=()=>{}, calls=[];
  const github={rest:{actions:{getWorkflowRun:run,listWorkflowRunArtifacts:listArtifacts,listJobsForWorkflowRunAttempt:listJobs}},
    paginate:async(fn,args)=>{calls.push(args);return fn===listArtifacts?artifacts:jobs.filter(j=>j.run_attempt===args.attempt_number);}};
  github.rest.actions.getWorkflowRun=async()=>({data:f.run});
  const {resolveTransfers}=require('./onprem-transfer-artifacts.cjs');
  const result=await resolveTransfers({github,context:{repo:{owner:'videoq-jp',repo:'videoq'},runId:7,sha},attempt:2});
  assert.equal(Object.keys(result.builds).length,8);
  assert.equal(result.builds['api-amd64'].producerAttempt,1);
  assert.equal(result.builds['transcription-gateway-arm64'].producerAttempt,2);
  assert.equal(result.chart.producerAttempt,1);
  assert.deepEqual(calls.filter(c=>c.attempt_number).map(c=>c.attempt_number),[1,2]);
});
test('workflow reader is isolated and only pre-publication build/chart downloads change',()=>{
  const fs=require('node:fs');
  const workflow=fs.readFileSync(require('node:path').join(__dirname,'../workflows/onprem-release.yml'),'utf8');
  const reader=workflow.split('  transfer-inputs:\n')[1].split('  publish:\n')[0];
  assert.match(reader,/actions: read/);
  assert.doesNotMatch(reader,/packages: write|id-token: write|attestations: write/);
  assert.match(workflow,/artifact-ids: \$\{\{ fromJSON\(needs.transfer-inputs.outputs.builds\)/);
  assert.match(workflow,/artifact-ids: \$\{\{ needs.transfer-inputs.outputs.chart \}\}/);
  assert.match(workflow,/name: onprem-release-\$\{\{ github.sha \}\}-attempt-\$\{\{ github.run_attempt \}\}/);
});
