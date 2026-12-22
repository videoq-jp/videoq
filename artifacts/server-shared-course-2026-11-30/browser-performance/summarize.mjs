import { readFile, writeFile } from 'node:fs/promises';
const directory = new URL('./', import.meta.url);
const prefix = process.argv.includes('--neutralized') ? 'neutralized-' : '';
const get = async name => JSON.parse(await readFile(new URL(name, directory), 'utf8'));
const isJs = resource => new URL(resource.name).pathname.endsWith('.js');
const bytes = list => list.reduce((sum, r) => sum + r.encodedBodySize, 0);
const transfer = list => list.reduce((sum, r) => sum + r.transferSize, 0);
const metrics = row => Object.fromEntries(row.metrics.map(m => [m.name, m.value]));
const rows = [];
for (const label of ['baseline', 'candidate']) for (const repetition of [1,2,3]) {
  const initial = await get(`${prefix}${label}-${repetition}-before-action.json`);
  const answer = await get(`${prefix}${label}-${repetition}-answer.json`);
  if (prefix && (!initial.probe.neutralizeVsc || !answer.probe.neutralizeVsc)) throw new Error('Missing DOM-removal condition');
  if (initial.observerCloneScript || answer.observerCloneScript || initial.probe.errors.length || answer.probe.errors.length) throw new Error('Invalid observed trial');
  if (!answer.answerVisible || !answer.hasMath || !answer.hasCitation || initial.timeOrigin !== answer.timeOrigin) throw new Error('Incomplete operation');
  const js = initial.resources.filter(isJs), allJs = answer.resources.filter(isJs);
  if (allJs.some(r => r.encodedBodySize !== r.decodedBodySize || r.responseStatus !== 200 || !r.transferSize)) throw new Error('Unexpected compression/cache/HTTP status');
  const pre = metrics(initial), post = metrics(answer);
  if (!('ScriptDuration' in pre) || !('ScriptDuration' in post)) throw new Error('Missing continuous CPU metrics');
  const added = answer.resources.slice(initial.resources.length), addedJs = added.filter(isJs);
  rows.push({label,repetition,initialJsEncodedBytes:bytes(js),initialJsTransferBytes:transfer(js),initialJsRequests:js.length,
    documentEncodedBytes:initial.navigation[0].encodedBodySize, documentTransferBytes:initial.navigation[0].transferSize,
    initialDocumentPlusJsEncodedBytes:initial.navigation[0].encodedBodySize + bytes(js),
    initialScriptMs:pre.ScriptDuration*1000,initialCompileMs:pre.V8CompileDuration*1000,initialTaskMs:pre.TaskDuration*1000,
    initialFcpMs:initial.paint.find(e=>e.name==='first-contentful-paint')?.startTime ?? null,
    operationAddedJsEncodedBytes:bytes(addedJs), operationAddedJsTransferBytes:transfer(addedJs),operationAddedJsRequests:addedJs.length,
    operationScriptMs:(post.ScriptDuration-pre.ScriptDuration)*1000,operationCompileMs:(post.V8CompileDuration-pre.V8CompileDuration)*1000,
    operationTaskMs:(post.TaskDuration-pre.TaskDuration)*1000,totalJsEncodedBytes:bytes(allJs),totalJsTransferBytes:transfer(allJs),
    totalScriptMs:post.ScriptDuration*1000,totalTaskMs:post.TaskDuration*1000,
    operationRscEncodedBytes:bytes(added.filter(r=>new URL(r.name).pathname.endsWith('.rsc'))),
    initialStorageKeys:initial.storageKeys,answerStorageKeys:answer.storageKeys});
}
const names = Object.keys(rows[0]).filter(k=>typeof rows[0][k]==='number'&&k!=='repetition');
const summaries = {};
for (const label of ['baseline','candidate']) {
  summaries[label] = Object.fromEntries(names.map(name=>{
    const values=rows.filter(r=>r.label===label).map(r=>r[name]).sort((a,b)=>a-b);
    return [name,{min:values[0],median:values[1],max:values[2]}];
  }));
}
const output={schemaVersion:1,conditions:{repetitions:3,cache:'disabled per target; no profile-wide clearing',compression:'identity for both',viewport:'1440x1000 @1 desktop',cpuThrottle:4,network:{latencyMs:150,downloadBytesPerSecond:200000,uploadBytesPerSecond:93750},
  extensionCondition:prefix ? 'vsc-controller DOM removed locally by MutationObserver in both builds; extensions still installed/running; not extension-free browser' : 'normal profile, rejected hydration cohort',
  initialBoundary:prefix ? 'before-action: input has React Fiber connection and is enabled; two captures separated by two animation frames; includes completed automatic route discovery' : 'server input readiness only; not sufficient as final hydration-complete baseline',
  operation:'Ego fill + Enter fixed synthetic question; wait for synthetic Markdown/math/citation answer and enabled composer; CDP domain continuously enabled in the same round',
  cpu:'CDP ScriptDuration/V8CompileDuration/TaskDuration in throttled browser; includes app and instrumentation/extension overhead; not isolated hydration or OS CPU usage',
  scope:'Local lab, fixed synthetic member/course/video/answer, no external AI. No claim of production CWV, INP, warm-cache or all-page performance.'},rows,summaries};
await writeFile(new URL(`${prefix}summary.json`,directory),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify(summaries,null,2));
