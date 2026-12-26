const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const {join}=require('node:path');
const {assessStrictLlamacpp}=require('./onprem-upstream-security.cjs');
const root=join(__dirname,'../..');
const policy=JSON.parse(readFileSync(join(root,'apps/inference/llamacpp/security/runtime-pins.json')));
// The deployment-policy job deliberately has no npm dependencies. Exercise its
// model-binding contract with explicit fixtures; native CI renders the real chart.
const models=Object.fromEntries(['chat','embedding'].map((name,index)=>[name,{
 modelRepo:`fixture/${name}`,modelRevision:(index?'b':'a').repeat(40),
 modelFile:`${name}.gguf`,modelSha256:(index?'2':'1').repeat(64),
}]));

function fixture(architecture='amd64') {
 const containers=['chat','embedding'].map(name=>({name,image:policy.image,
  args:['--model',`/models/${models[name].modelRevision}/${models[name].modelFile}`,'--offline'],
  env:[{name:'HF_HUB_OFFLINE',value:'1'}],securityContext:{allowPrivilegeEscalation:false,readOnlyRootFilesystem:true,capabilities:{drop:['ALL']}},
  volumeMounts:[{name:'models',mountPath:'/models',readOnly:true},{name:'tmp',mountPath:'/tmp'}]}));
 const profiles=Array.from({length:3},()=>[{kind:'Deployment',spec:{template:{spec:{automountServiceAccountToken:false,
  securityContext:{runAsNonRoot:true,runAsUser:10001},containers:structuredClone(containers),volumes:[{name:'tmp',emptyDir:{sizeLimit:'256Mi'}}]}}}}]);
 const report={SchemaVersion:2,ArtifactType:'container_image',Metadata:{RepoDigests:[policy.image],OS:policy.os,
  ImageConfig:{architecture,os:'linux',config:{Entrypoint:policy.imageEntrypoint,User:'10001:10001',Labels:{'org.opencontainers.image.revision':policy.sourceRevision,
   'io.videoq.llamacpp.upstream.image':policy.upstreamImages[architecture],'io.videoq.llamacpp.upstream.revision':policy.upstreamRevision}}}},
  Results:[{Class:'os-pkgs',Type:'wolfi',Packages:Object.entries(policy.requiredOsPackages).map(([Name,Version])=>({Name,Version,
   Identifier:{PURL:`pkg:apk/wolfi/${Name}@${Version}?arch=${{amd64:'x86_64',arm64:'aarch64'}[architecture]}&distro=wolfi-${policy.os.Name}`}})),Vulnerabilities:[]}]};
 const runtime={schemaVersion:1,engine:'llamacpp',image:policy.image,architecture,nativeArchitecture:architecture,
  platformImage:policy.platformImages[architecture],sourceRevision:policy.sourceRevision,candidate:false,upstreamImage:policy.upstreamImages[architecture],
  verifierSha256:createHash('sha256').update(readFileSync(join(root,'apps/inference/llamacpp/verify_runtime.py'))).digest('hex'),
  servers:Object.fromEntries(containers.map(c=>[c.name,{args:c.args,model:{repo:models[c.name].modelRepo,revision:models[c.name].modelRevision,file:models[c.name].modelFile,sha256:models[c.name].modelSha256},
   health:{status:'ok'},confinement:{user:'10001:10001',networkMode:'none',readOnlyRootfs:true,capDrop:['ALL']}}]))};
 runtime.servers.chat.chat={answer:'確認完了',streamedAnswer:'確認完了',streamDone:true};
 runtime.servers.embedding.embedding={count:2,dimensions:[1536,1536],finiteNonzero:true,vectorsDiffer:true};
 return {report,runtime,profiles,architecture};
}
const assess=f=>assessStrictLlamacpp(f.report,policy,f.architecture,f.profiles,f.runtime,models);

test('both native platforms require the fixed wolfi runtime packages and accept no finding exceptions',()=>{
 for(const architecture of ['amd64','arm64']){
  const f=fixture(architecture);const result=assess(f);
  assert.equal(result.mode,'strict-no-exceptions');assert.deepEqual(result.accepted,[]);assert.deepEqual(result.blocking,[]);
  f.report.Results[0].Vulnerabilities.push({Severity:'HIGH',VulnerabilityID:'CVE-2026-136270',PkgName:'glibc-2.44'});
  assert.equal(assess(f).blocking.length,1);
 }
});

test('new HIGH, CRITICAL and UNKNOWN findings block while lower findings remain visible',()=>{
 const f=fixture();f.report.Results[0].Vulnerabilities=['HIGH','CRITICAL','UNKNOWN','MEDIUM','LOW'].map(Severity=>({Severity,VulnerabilityID:'new-'+Severity}));
 assert.equal(assess(f).blocking.length,3);assert.equal(f.report.Results[0].Vulnerabilities.length,5);
});

test('missing or old packages, changed image identity and suppression cannot pass an empty clean scan',()=>{
 for(const mutate of [f=>f.report.Results=[],f=>f.report.Results[0].Packages=[],
  f=>f.report.Results[0].Packages[0].Version='2.44-r32',f=>f.report.Results[0].Type='ubuntu',
  f=>f.report.Metadata.ImageConfig.config.User='root',f=>f.report.Metadata.ImageConfig.config.Labels['io.videoq.llamacpp.upstream.image']='other',f=>f.report.Results[0].Packages[0].Identifier.PURL+='-wrong',
  f=>f.report.Metadata.RepoDigests=[],f=>f.report.Metadata.ImageConfig.architecture='arm64',
  f=>f.report.Metadata.ImageConfig.config.Labels['org.opencontainers.image.revision']='other',
  f=>f.report.Results[0].ModifiedFindings=[{}],f=>f.report.Results[0].ExperimentalModifiedFindings=[{}]]){
  const f=fixture();mutate(f);assert.throws(()=>assess(f));
 }
});

test('native model evidence must match exact chart arguments, models, platform, source and confinement',()=>{
 for(const mutate of [f=>delete f.runtime,f=>f.runtime.nativeArchitecture='arm64',
  f=>f.runtime.platformImage=policy.platformImages.arm64,f=>f.runtime.verifierSha256='stale',
  f=>f.runtime.sourceRevision='other',f=>f.runtime.candidate=true,f=>f.runtime.upstreamImage='other',f=>f.runtime.servers.chat.args=['--model','other'],
  f=>f.runtime.servers.chat.model.sha256='bad',f=>f.runtime.servers.chat.confinement.networkMode='bridge',
  f=>f.runtime.servers.chat.confinement.readOnlyRootfs=false,f=>f.runtime.servers.chat.chat.streamDone=false,
  f=>f.runtime.servers.embedding.embedding.dimensions=[384,384],f=>f.runtime.servers.embedding.embedding.finiteNonzero=false]){
  const f=fixture();mutate(f);assert.throws(()=>assess(f));
 }
});
