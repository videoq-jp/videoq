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
  ImageConfig:{architecture,os:'linux',config:{Entrypoint:policy.imageEntrypoint,Labels:{'org.opencontainers.image.revision':policy.sourceRevision}}}},
  Results:[{Class:'os-pkgs',Type:'ubuntu',Packages:Object.entries(policy.requiredOsPackages).map(([Name,Version])=>({Name,Version,
   Identifier:{PURL:`pkg:deb/ubuntu/${Name}@${Version}?arch=${architecture}&distro=ubuntu-${policy.os.Name}`}})),Vulnerabilities:[]}]};
 const runtime={schemaVersion:1,engine:'llamacpp',image:policy.image,architecture,nativeArchitecture:architecture,
  platformImage:policy.platformImages[architecture],sourceRevision:policy.sourceRevision,
  verifierSha256:createHash('sha256').update(readFileSync(join(root,'apps/inference/llamacpp/verify_runtime.py'))).digest('hex'),
  servers:Object.fromEntries(containers.map(c=>[c.name,{args:c.args,model:{repo:models[c.name].modelRepo,revision:models[c.name].modelRevision,file:models[c.name].modelFile,sha256:models[c.name].modelSha256},
   health:{status:'ok'},confinement:{user:'10001:10001',networkMode:'none',readOnlyRootfs:true,capDrop:['ALL']}}]))};
 runtime.servers.chat.chat={answer:'確認完了',streamedAnswer:'確認完了',streamDone:true};
 runtime.servers.embedding.embedding={count:2,dimensions:[1536,1536],finiteNonzero:true,vectorsDiffer:true};
 return {report,runtime,profiles,architecture};
}
const assess=f=>assessStrictLlamacpp(f.report,policy,f.architecture,f.profiles,f.runtime,models);

test('both native platforms require real fixed APT packages and accept no finding exceptions',()=>{
 for(const architecture of ['amd64','arm64']){
  const f=fixture(architecture);const result=assess(f);
  assert.equal(result.mode,'strict-no-exceptions');assert.deepEqual(result.accepted,[]);assert.deepEqual(result.blocking,[]);
  f.report.Results[0].Vulnerabilities.push({Severity:'HIGH',VulnerabilityID:'CVE-2026-109518',PkgName:'apt'});
  assert.equal(assess(f).blocking.length,1);
 }
});

test('new HIGH, CRITICAL and UNKNOWN findings block while lower findings remain visible',()=>{
 const f=fixture();f.report.Results[0].Vulnerabilities=['HIGH','CRITICAL','UNKNOWN','MEDIUM','LOW'].map(Severity=>({Severity,VulnerabilityID:'new-'+Severity}));
 assert.equal(assess(f).blocking.length,3);assert.equal(f.report.Results[0].Vulnerabilities.length,5);
});

test('missing or old packages, changed image identity and suppression cannot pass an empty clean scan',()=>{
 for(const mutate of [f=>f.report.Results=[],f=>f.report.Results[0].Packages=[],
  f=>f.report.Results[0].Packages[0].Version='2.8.3',f=>f.report.Results[0].Packages[0].Identifier.PURL+='-wrong',
  f=>f.report.Metadata.RepoDigests=[],f=>f.report.Metadata.ImageConfig.architecture='arm64',
  f=>f.report.Metadata.ImageConfig.config.Labels['org.opencontainers.image.revision']='other',
  f=>f.report.Results[0].ModifiedFindings=[{}],f=>f.report.Results[0].ExperimentalModifiedFindings=[{}]]){
  const f=fixture();mutate(f);assert.throws(()=>assess(f));
 }
});

test('native model evidence must match exact chart arguments, models, platform, source and confinement',()=>{
 for(const mutate of [f=>delete f.runtime,f=>f.runtime.nativeArchitecture='arm64',
  f=>f.runtime.platformImage=policy.platformImages.arm64,f=>f.runtime.verifierSha256='stale',
  f=>f.runtime.sourceRevision='other',f=>f.runtime.servers.chat.args=['--model','other'],
  f=>f.runtime.servers.chat.model.sha256='bad',f=>f.runtime.servers.chat.confinement.networkMode='bridge',
  f=>f.runtime.servers.chat.confinement.readOnlyRootfs=false,f=>f.runtime.servers.chat.chat.streamDone=false,
  f=>f.runtime.servers.embedding.embedding.dimensions=[384,384],f=>f.runtime.servers.embedding.embedding.finiteNonzero=false]){
  const f=fixture();mutate(f);assert.throws(()=>assess(f));
 }
});

const {assessPatchedLlamacpp,ociConfigDigest}=require('./onprem-upstream-security.cjs');
const patched=JSON.parse(readFileSync(join(root,'apps/inference/llamacpp/security/patched-runtime.json')));
const candidateDigests=['sha256:'+'c'.repeat(64),'sha256:'+'d'.repeat(64)];
function patchedFixture(architecture='amd64'){
 const f=fixture(architecture);
 f.report.Metadata.RepoDigests=[];
 const os=f.report.Results[0];os.Packages=[];
 for(const [Name,Version] of Object.entries(patched.requiredOsPackages)) os.Packages.push({Name,Version,
  Identifier:{PURL:`pkg:deb/ubuntu/${Name}@${encodeURIComponent(Version)}?arch=${Name==='login.defs'?'all':architecture}&distro=ubuntu-${policy.os.Name}`},Locations:['/var/lib/dpkg/status']});
 f.report.Results.push({Class:'lang-pkgs',Type:'go-module',Packages:[{Name:'stdlib',Version:'go1.27.3',Locations:['/usr/local/bin/other']}],Vulnerabilities:[]});
 f.runtime.candidate={upstream:policy.platformImages[architecture],ubuntuSnapshot:patched.ubuntuSnapshot,imageId:candidateDigests[0],
  removedPaths:patched.removedPaths,osPackages:patched.requiredOsPackages};
 for(const server of Object.values(f.runtime.servers)) server.imageId=candidateDigests[0];
 return f;
}
const assessPatched=(f,p=patched,d=candidateDigests)=>assessPatchedLlamacpp(f.report,policy,p,f.architecture,f.profiles,f.runtime,models,d);

test('patched candidate passes on both platforms only with the pinned base, dated fixes and a clean unsuppressed scan',()=>{
 for(const architecture of ['amd64','arm64']){
  const f=patchedFixture(architecture);const result=assessPatched(f);
  assert.equal(result.mode,'strict-no-exceptions');assert.deepEqual(result.accepted,[]);assert.deepEqual(result.blocking,[]);
  assert.equal(result.upstream,policy.platformImages[architecture]);assert.equal(result.ubuntuSnapshot,patched.ubuntuSnapshot);
  f.runtime.candidate.imageId=candidateDigests[1];for(const s of Object.values(f.runtime.servers)) s.imageId=candidateDigests[1];
  assert.deepEqual(assessPatched(f).blocking,[]);
  for(const Severity of ['HIGH','CRITICAL','UNKNOWN']){
   const g=patchedFixture(architecture);g.report.Results[0].Vulnerabilities.push({Severity,VulnerabilityID:'CVE-2026-136270',PkgName:'libc6'});
   assert.equal(assessPatched(g).blocking.length,1);
  }
 }
});

test('patched candidate rejects a different base, snapshot, image, old packages, pebble, suppression or weakened policy',()=>{
 for(const mutate of [
  f=>f.runtime.candidate.upstream=policy.platformImages.arm64,
  f=>f.runtime.candidate.ubuntuSnapshot='20261201T000000Z',
  f=>{f.runtime.candidate.imageId='sha256:'+'e'.repeat(64);},
  f=>f.runtime.servers.chat.imageId='sha256:'+'e'.repeat(64),
  f=>f.runtime.candidate.osPackages={...patched.requiredOsPackages,libc6:'2.43-2ubuntu2.7'},
  f=>delete f.runtime.candidate,
  f=>f.report.Results[0].Packages=f.report.Results[0].Packages.filter(p=>p.Name!=='libc6'),
  f=>f.report.Results[0].Packages.find(p=>p.Name==='passwd').Version='1:4.17.4-2ubuntu3',
  f=>f.report.Results[0].Packages.find(p=>p.Name==='passwd').Identifier.PURL=`pkg:deb/ubuntu/passwd@1:4.17.4-2ubuntu3.2?arch=${f.architecture}&distro=ubuntu-26.04`,
  f=>f.report.Results[0].Packages.find(p=>p.Name==='libc6').Identifier.PURL=`pkg:deb/ubuntu/libc6@2.43-2ubuntu2.9?arch=s390x&distro=ubuntu-26.04`,
  f=>f.report.Results[1].Packages[0].Locations=['/usr/bin/pebble'],
  f=>f.report.Results[1].Packages[0].Locations=['/var/lib/pebble/default/layers/x'],
  f=>f.report.Results[0].ModifiedFindings=[{}],f=>f.report.Results[0].ExperimentalModifiedFindings=[{}],
  f=>f.report.Metadata.ImageConfig.config.Labels['org.opencontainers.image.revision']='other',
  f=>f.report.Metadata.ImageConfig.config.Cmd=['--help'],f=>f.report.Metadata.ImageConfig.architecture='arm64',
  f=>f.runtime.servers.chat.confinement.networkMode='bridge',f=>f.runtime.verifierSha256='stale']){
  const f=patchedFixture();mutate(f);assert.throws(()=>assessPatched(f));
 }
 const {apt,...withoutApt}=patched.requiredOsPackages;
 for(const p of [{...patched,requiredOsPackages:withoutApt},{...patched,mode:'exceptions'},{...patched,removedPaths:['/usr/bin/pebble']},{...patched,requiredOsPackages:{}},{...patched,ubuntuSnapshot:'latest'}])
  assert.throws(()=>assessPatched(patchedFixture(),p));
 assert.throws(()=>assessPatched(patchedFixture(),patched,[candidateDigests[1],'sha256:'+'f'.repeat(64)]));
});

test('the candidate OCI layout must contain exactly one native manifest with an intact config',()=>{
 const {mkdtempSync,mkdirSync,writeFileSync,rmSync}=require('node:fs');const {tmpdir}=require('node:os');
 const dir=mkdtempSync(join(tmpdir(),'llamacpp-oci-'));
 try{
  const put=data=>{const digest='sha256:'+createHash('sha256').update(data).digest('hex');mkdirSync(join(dir,'blobs','sha256'),{recursive:true});
   writeFileSync(join(dir,'blobs','sha256',digest.slice(7)),data);return digest;};
  const config=put(Buffer.from('{"architecture":"amd64"}'));
  const manifest=put(Buffer.from(JSON.stringify({config:{digest:config},layers:[]})));
  writeFileSync(join(dir,'index.json'),JSON.stringify({manifests:[{digest:manifest,platform:{architecture:'amd64',os:'linux'}}]}));
  assert.deepEqual(ociConfigDigest(dir,'amd64'),[config,manifest]);
  writeFileSync(join(dir,'blobs','sha256',config.slice(7)),'tampered');
  assert.throws(()=>ociConfigDigest(dir,'amd64'));
  writeFileSync(join(dir,'index.json'),JSON.stringify({manifests:[{digest:manifest},{digest:manifest}]}));
  assert.throws(()=>ociConfigDigest(dir,'amd64'));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
