const {test} = require('node:test');
const assert = require('node:assert/strict');
const decide = require('./onprem-release-needed.cjs').normalReleaseNeeded;
const A='a'.repeat(40), B='b'.repeat(40), repo={owner:'videoq-jp',repo:'videoq'};
function configured(gate) {
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  const module={exports:{}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'onprem-release-needed.cjs'),'utf8'),{
    module,require(name){assert.equal(name,'./web-only-release.cjs');return gate;},
  },{timeout:100});
  return module.exports;
}
test('production wrapper requires shared exact admission before suppressing On-prem and never calls publishing APIs',async()=>{
  const f=fixture();f.workflowSha=B;
  const admitted={scope:'web-only',digest:'fixed',web:'true',api:'false',worker:'false',migrate:'false',docs:'false'};
  let checked=false;
  const gate={readSourcePolicy:()=>({scope:'web-only'}),resolveConfiguredRelease(options,filters){
    assert.deepEqual({...options},{event:'workflow_run',source:B,workflow:B});assert.equal(Object.keys(filters).length,0);
    checked=true;return admitted;
  }};
  assert.equal((await configured(gate)(f)).needed,false);assert.equal(checked,true);assert.deepEqual(f.calls,[]);
  for(const patch of [{scope:'normal'},{web:'false'},{api:'true'},{worker:'true'},{migrate:'true'},{docs:'true'}]) {
    await assert.rejects(configured({...gate,resolveConfiguredRelease:()=>({...admitted,...patch})})(f));
    assert.deepEqual(f.calls,[]);
  }
  await assert.rejects(configured({...gate,resolveConfiguredRelease(){throw Error('unreviewed tree');}})(f),/unreviewed/);
  await assert.rejects(configured({...gate,readSourcePolicy:()=>({scope:'unknown'})})(f),/Unknown/);
  const normal=fixture({files:[{filename:'apps/api/src/app.ts'}]});
  assert.equal((await configured({readSourcePolicy:()=>({scope:'normal'})})(normal)).needed,true);
  assert.equal(normal.calls.filter(c=>c[0]==='compare').length,1);
});

test('actual On-prem graph closes every side-effect job when exact source needed is false',()=>{
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const text=fs.readFileSync(path.join(__dirname,'../workflows/onprem-release.yml'),'utf8');
  // Finite graph syntax: no installed YAML dependency in the security job.
  const sections=text.split(/^jobs:\n/m);assert.equal(sections.length,2);
  const entries=[...sections[1].matchAll(/^  ([a-z][a-z0-9-]*):\n/gm)];
  assert.ok(entries.length>1);const workflow={jobs:{}};
  for(let i=0;i<entries.length;i++){
    const block=sections[1].slice(entries[i].index+entries[i][0].length,entries[i+1]?.index);
    const fields=name=>[...block.matchAll(new RegExp('^    '+name+': (.+)$','gm'))];
    const needs=fields('needs'),conditions=fields('if');assert.ok(needs.length<=1&&conditions.length<=1);
    const value=needs[0]?.[1];
    if(entries[i][1]!=='source')assert.match(value??'',/^(?:[a-z][a-z0-9-]*|\[[a-z][a-z0-9-]*(?:, [a-z][a-z0-9-]*)*\])$/);
    const parents=value?.replace(/^\[|\]$/g,'').split(', ');
    workflow.jobs[entries[i][1]]={needs:parents,if:conditions[0]?.[1],block};
  }
  function reachable(needed) {
    const states={source:{result:'success',outputs:{needed}}};
    for(const [name,job] of Object.entries(workflow.jobs)) {
      if(name==='source')continue;
      const parents=typeof job.needs==='string'?[job.needs]:job.needs;
      assert.ok(parents?.length && parents.every(parent=>states[parent]),name);
      let allow=parents.every(parent=>states[parent].result==='success');
      if(job.if) {
        const expression=job.if.replace(/needs\.([\w-]+)\.(?:outputs\.(\w+)|(result))/g,
          (_,key,output)=>JSON.stringify(output?states[key].outputs[output]:states[key].result));
        allow=allow&&vm.runInNewContext(expression,{}, {timeout:100});
      }
      states[name]={result:allow?'success':'skipped',outputs:{}};
    }
    return states;
  }
  const closed=reachable('false'),normal=reachable('true');
  for(const name of Object.keys(workflow.jobs).filter(name=>name!=='source')) {
    assert.equal(closed[name].result,'skipped',name);assert.equal(normal[name].result,'success',name);
  }
  const source=workflow.jobs.source.block;
  assert.match(source,/TRUSTED_WORKFLOW_SHA: \$\{\{ github\.workflow_sha \}\}/);
  assert.match(source,/workflowSha:process\.env\.TRUSTED_WORKFLOW_SHA/);
  assert.match(source,/uses: actions\/checkout@[a-f0-9]{40}[^\n]*\n        with:\n          ref: \$\{\{ github\.workflow_sha \}\}\n          persist-credentials: false\n          fetch-depth: 0/);
  assert.match(text,/^permissions:\n  contents: read\nconcurrency:\n  group: onprem-release\n  cancel-in-progress: false\njobs:\n/m);
});
function fixture({files=[],status='ahead',commits=2,releases,runPatch={}}={}) {
  const calls=[];
  const release={id:1,tag_name:`onprem-${A}-42-1`,target_commitish:A,draft:false,prerelease:false,
    published_at:'2026-11-12T00:00:00Z',assets:[{name:'release.json'},{name:'release.sigstore.json'}]};
  const github={rest:{repos:{listReleases(){}},actions:{async getWorkflowRun(p){
    calls.push(['run',p]);return {data:{status:'completed',conclusion:'success',head_branch:'main',
      head_sha:A,run_attempt:1,path:'.github/workflows/onprem-release.yml',
      repository:{full_name:'videoq-jp/videoq'},head_repository:{full_name:'videoq-jp/videoq'},...runPatch}};
  }}},async paginate(method,p){assert.equal(method,github.rest.repos.listReleases);calls.push(['releases',p]);return releases??[release];},
  async request(route,p){assert.equal(route,'GET /repos/{owner}/{repo}/compare/{basehead}');
    assert.equal(p.basehead,`${A}...${B}`);calls.push(['compare',p]);return {data:{status,total_commits:commits,files}};}};
  return {github,context:{repo,eventName:'workflow_run'},sha:B,calls};
}
test('documentation, adopted pins and retention housekeeping retain the existing release',async()=>{
  const f=fixture({files:['README.md','docs/guides/lab-gitops.md','apps/docs/i18n/ja/guide.md',
    '.github/deployment-pins/vast4090.json','.github/scripts/onprem_distribution.py',
    '.github/scripts/test_onprem_distribution.py','.github/workflows/onprem-retention.yml'].map(filename=>({filename}))});
  assert.equal((await decide(f)).needed,false);
  assert.equal(f.calls.filter(c=>c[0]==='compare').length,1);
});
test('runtime, bootstrap, charts and release verification policy changes still publish',async()=>{
  for(const filename of ['apps/api/src/app.ts','apps/web/src/App.tsx','apps/worker/app.py',
    'apps/inference/whisper/provision.py','packages/trpc/src/index.ts','charts/videoq-inference/values.yaml',
    'infra/ansible/roles/lab/tasks/main.yml','scripts/gitops/promote.py','scripts/onprem/public_release.py',
    '.github/workflows/onprem-release.yml','.github/scripts/verify-onprem-artifacts.cjs','package-lock.json','unknown-input']) {
    assert.equal((await decide(fixture({files:[{filename}]}))).needed,true,filename);
  }
});
test('unreleased code is not lost when the newest commit only edits documentation',async()=>{
  const f=fixture({commits:4,files:[{filename:'docs/guides/lab-gitops.md'},{filename:'apps/inference/whisper/provision.py'}]});
  assert.equal((await decide(f)).needed,true);
  assert.equal(f.calls.find(c=>c[0]==='compare')[1].basehead,`${A}...${B}`);
});
test('renaming runtime code into an ignored directory cannot hide its removal',async()=>{
  assert.equal((await decide(fixture({files:[{filename:'docs/old.ts',previous_filename:'apps/api/src/old.ts'}]}))).needed,true);
  assert.equal((await decide(fixture({files:[{filename:'docs/new.md',previous_filename:'docs/old.md'}]}))).needed,false);
  assert.equal((await decide(fixture({files:[{filename:'docs-like/runtime.ts'}]}))).needed,true);
});
test('unverifiable or absent published baselines require a release',async()=>{
  assert.equal((await decide(fixture({releases:[]}))).needed,true);
  for(const runPatch of [{conclusion:'failure'},{head_sha:B},{run_attempt:2},{head_branch:'feature'},
    {path:'.github/workflows/ci.yml'},{repository:{full_name:'other/repo'}},{head_repository:{full_name:'fork/videoq'}}]) {
    assert.equal((await decide(fixture({runPatch}))).needed,true);
  }
});
test('unknown, non-forward and possibly truncated comparisons never skip a release',async()=>{
  for(const status of ['behind','diverged','unknown']) assert.equal((await decide(fixture({status}))).needed,true);
  assert.equal((await decide(fixture({files:Array.from({length:100},(_,n)=>({filename:`docs/${n}.md`}))}))).needed,true);
  for(const commits of [0,101,undefined,1.5]) {
    const f=fixture();f.github.request=async()=>({data:{status:'ahead',files:[],total_commits:commits}});
    assert.equal((await decide(f)).needed,true);
  }
  const f=fixture();f.github.request=async()=>({data:{status:'ahead',total_commits:1}});
  assert.equal((await decide(f)).needed,true);
});
test('manual requests force a release, while an already released automatic source does not rebuild',async()=>{
  const f=fixture();f.context.eventName='workflow_dispatch';
  assert.equal((await decide(f)).needed,true);assert.deepEqual(f.calls,[]);
  const same=fixture();same.sha=A;
  assert.equal((await decide(same)).needed,false);
  assert.equal(same.calls.filter(c=>c[0]==='compare').length,0);
});
test('API failures do not silently turn a release into a skipped run',async()=>{
  const f=fixture();f.github.request=async()=>{throw new Error('API unavailable');};
  await assert.rejects(decide(f),/API unavailable/);
});
test('invalid repository, source or event is rejected before API use',async()=>{
  for(const patch of [{sha:'main'},{context:{repo:{owner:'other',repo:'videoq'},eventName:'workflow_run'}},
    {context:{repo,eventName:'pull_request'}}]) {
    const f=fixture();Object.assign(f,patch);await assert.rejects(decide(f));assert.deepEqual(f.calls,[]);
  }
});

test('daily retention applies expired-build cleanup while manual runs still default to plan-only',()=>{
  const {readFileSync}=require('node:fs');
  const {join}=require('node:path');
  const {runInNewContext}=require('node:vm');
  const text=readFileSync(join(__dirname,'../workflows/onprem-retention.yml'),'utf8');
  assert.match(text,/schedule:\n\s+- cron: '\d+ \d+ \* \* \*'/);
  const expression=text.match(/- name: Revalidate all references before applying the saved plan\n\s+if: (.*)/)[1];
  const apply=(event,requested=false)=>runInNewContext(expression,{github:{event_name:event},inputs:{apply:requested}},{timeout:100});
  assert.equal(apply('schedule'),true);
  assert.equal(apply('workflow_run'),true);
  assert.equal(apply('workflow_dispatch'),false);
  assert.equal(apply('workflow_dispatch',true),true);
});
