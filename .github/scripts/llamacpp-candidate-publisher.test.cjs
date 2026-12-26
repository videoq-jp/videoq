const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const publisher=readFileSync('.github/workflows/llamacpp-candidate-publish.yml','utf8');
const script=readFileSync('.github/scripts/llamacpp-candidate-publication.py','utf8');
function job(text,name){return text.split(`\n  ${name}:\n`)[1].split(/\n  [a-z][a-z-]*:\n/)[0];}
test('publisher runs only from its uniquely reviewed tag and exact revision',()=>{
 assert.match(publisher,/^on:\n  workflow_call:\n/m);
 assert.doesNotMatch(publisher,/pull_request|push:|schedule:|workflow_run:|pull_request_target|workflow_dispatch:/);
 assert.match(job(publisher,'source'),/inputs\.mode == 'llamacpp-candidate-publish' && github\.ref == 'refs\/tags\/videoq-llamacpp-candidate-publisher-20261226-v2'/);
 assert.match(job(publisher,'source'),/test "\$REVIEWED_REVISION" = "\$GITHUB_SHA"/);
 assert.match(job(publisher,'source'),/test "\$REVIEWED_REVISION" = "\$WORKFLOW_SHA"/);
});
test('writers execute only pinned trusted tooling and copy fixed approved OCI data',()=>{
 for(const name of ['source','validate','independent-readback'])assert.doesNotMatch(job(publisher,name),/packages: write/);
 const writer=job(publisher,'publish');
 assert.match(writer,/needs: \[source, validate\]/);
 assert.match(writer,/sparse-checkout: \.github\/scripts/);
 assert.doesNotMatch(writer,/docker (?:build|run|load)|npm |pip |secrets\.|secrets: inherit/);
 assert.match(writer,/oras cp --from-oci-layout/);
 assert.ok(writer.indexOf('llamacpp-candidate-publication.py --directory')<writer.indexOf('oras login'));
 const index=job(publisher,'index');
 assert.match(index,/needs: \[source, publish\]/);
 assert.doesNotMatch(index,/actions\/checkout|docker |npm |pip /);
 assert.match(index,/oras manifest index create/);
 const readback=job(publisher,'independent-readback');
 assert.match(readback,/anonymous-docker/);
 assert.doesNotMatch(readback,/oras login|security-config:/);
 assert.match(readback,/verify_candidate\.py/);
});
test('authorization is pinned to one run, its artifacts and the strict scan',()=>{
 assert.match(script,/^RUN = 51940992085$/m);
 assert.match(script,/llamacpp-runtime-candidate\.yml/);
 assert.match(script,/Blocking vulnerability in candidate/);
 assert.match(script,/ignoredMatches/);
});
