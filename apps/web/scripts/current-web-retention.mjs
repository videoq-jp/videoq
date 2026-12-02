// Reviewed current-production input. No network or publication API is used here.
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
const hash=b=>createHash('sha256').update(b).digest('hex');
export const CURRENT_CUSTODY=Object.freeze({
  repository:'videoq-jp/videoq', repositoryId:1083911938,
  source:'f3d6bff612c9cd80da6315fe23c13f39ea401993',
  custodySource:'aab931b4726888861eae7fc014679b0ebead5ab7',
  workflow:'.github/workflows/rsc-retained-build.yml', run:'46849734404', attempt:1,
  artifact:'15588306152', archiveSha256:'f4c0b71ab578a09f8a3105f56094b715cd1e957d6a4e1f75c1cb23e7ede9b0f3',
  expiresAt:'2026-12-09T09:19:01Z',
  originalArtifact:'15540034918', originalRun:'46749333524', originalAttempt:1,
  originalExpiresAt:'2026-12-02T21:33:51Z',
  innerArchiveSha256:'01f14c78a922b24b9f2388c7efab9afbffa34a83a90a124e1b70bf03187a6c5a',
  manifestSha256:'719c705fd938611d33f72df8d4aa442bf8730bb51fc1b794701e4211fca3d29c',
});
export const CURRENT_REVIEWED=JSON.parse(await readFile(new URL('./current-web-retention.json',import.meta.url),'utf8'));

export async function verifyCurrentCoverage(publicRoot) {
  for(const asset of CURRENT_REVIEWED.assets) {
    const expected=CURRENT_REVIEWED.manifest.files.find(f=>f.path==='assets/'+asset);
    const bytes=await readFile(resolve(publicRoot,asset));
    if(!expected || bytes.length!==expected.bytes || hash(bytes)!==expected.sha256)throw Error('Current production asset missing or changed: '+asset);
  }
}

export async function currentInput(archive, output) {
  archive=resolve(archive);output=resolve(output);
  if(Date.now()>=Date.parse(CURRENT_CUSTODY.expiresAt))throw Error('Current custody expired; new reviewed input required');
  if(hash(await readFile(archive))!==CURRENT_CUSTODY.archiveSha256)throw Error('Current custody digest mismatch');
  // Pinned wrapper and inner bytes are verified before any output is created.
  const program=`import sys,zipfile,hashlib,json,io,pathlib,stat,datetime
outer=zipfile.ZipFile(sys.argv[1]); names=outer.namelist()
assert len(names)==2 and set(names)=={'f3-application.zip','custody-source.json'}
inner=outer.read('f3-application.zip'); receipt=json.loads(outer.read('custody-source.json'))
assert hashlib.sha256(inner).hexdigest()=='${CURRENT_CUSTODY.innerArchiveSha256}'
assert receipt['source']=='${CURRENT_CUSTODY.source}' and receipt['originalArchiveSHA256']=='${CURRENT_CUSTODY.innerArchiveSha256}'
a=receipt['originalArtifact']; r=receipt['originalRun']
assert a['id']==15540034918 and r['id']==46749333524 and r['run_attempt']==1 and r['conclusion']=='success'
assert a['expires_at']=='${CURRENT_CUSTODY.originalExpiresAt}' and a['expired']==False
assert datetime.datetime.fromisoformat(receipt['verifiedAt'])<datetime.datetime.fromisoformat(a['expires_at'].replace('Z','+00:00'))
z=zipfile.ZipFile(io.BytesIO(inner)); entries=z.infolist()
assert len(entries)==len({e.filename for e in entries})
for e in entries:
 p=pathlib.PurePosixPath(e.filename)
 assert not p.is_absolute() and '..' not in p.parts and '\\\\' not in e.filename and not stat.S_ISLNK(e.external_attr>>16)
root=pathlib.Path(sys.argv[2]); root.mkdir(mode=0o700)
for e in entries:
 if e.filename.startswith('web/assets/') and not e.is_dir():
  p=root/e.filename.removeprefix('web/');p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(z.read(e))
`;
  execFileSync('python3',['-c',program,archive,output],{stdio:'pipe'});
  const manifest=Buffer.from(JSON.stringify(CURRENT_REVIEWED.manifest,null,2)+'\n');
  if(hash(manifest)!==CURRENT_CUSTODY.manifestSha256)throw Error('Current reviewed manifest mismatch');
  const manifestPath=output+'-manifest.json';
  await writeFile(manifestPath,manifest,{flag:'wx',mode:0o600});
  return {...CURRENT_REVIEWED.contracts,source:CURRENT_CUSTODY.source,root:output,
    archive,archiveSha256:CURRENT_CUSTODY.archiveSha256,
    manifest:manifestPath,manifestSha256:CURRENT_CUSTODY.manifestSha256,
    publicPrefix:'assets',assets:CURRENT_REVIEWED.assets};
}
