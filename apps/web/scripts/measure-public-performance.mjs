// Invoke inside the existing Ego taskspace; never creates a browser/profile.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const option = name => process.argv[process.argv.indexOf(name) + 1];
const space = Number(option('--space'));
const variant = option('--variant');
const scenario = option('--scenario');
if (!Number.isSafeInteger(space) || !['control', 'native'].includes(variant) || !['landing', 'guide', 'legal', 'pricing'].includes(scenario)) throw new Error('--space ID --variant control|native --scenario landing|guide|legal|pricing required');
const web = resolve(import.meta.dirname, '..');
const origins = JSON.parse(readFileSync(resolve(web, 'node_modules/.cache/videoq-public-performance/origins.json'), 'utf8'));
const hash = value => createHash('sha256').update(value).digest('hex');
const revision = directory => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: directory, encoding: 'utf8' }).trim();
const diff = directory => execFileSync('git', ['diff', '--binary'], { cwd: directory });
const control = resolve(origins.controlDist, '..');
const lock = readFileSync(resolve(web, '../../package-lock.json'));
if (hash(lock) !== hash(readFileSync(resolve(control, '../../package-lock.json')))) throw new Error('Control dependencies differ');
const pageFile = { landing: 'index.html', guide: 'guides.html', legal: 'terms.html', pricing: 'pricing.html' }[scenario];
const metadata = { revision: revision(web), dirty: diff(web).length > 0, controlRevision: revision(control), controlSourcePatchSha256: hash(diff(control)),
  dependencyLockSha256: hash(lock), fixtureSourceSha256: hash(readFileSync(resolve(web, 'scripts/performance-fixtures.mjs'))),
  pageReadinessInstrumentationSha256: hash(readFileSync(resolve(web, 'src/lib/useMeasuredPageReady.ts'))),
  controlHtmlSha256: hash(readFileSync(resolve(origins.controlDist, pageFile))), nativeHtmlSha256: hash(readFileSync(resolve(web, 'dist', pageFile))),
  data: 'Identical anonymous synthetic catalog/user API and gzip level 9 delivery. Control is the pre-public-migration source with page-commit instrumentation only, using the identical installed dependency lock. Native pricing uses the actual Node HTTP adapter plus same local API.',
};
const source = `
const task=await taskSpace(${space});const page=task.page('p1');
const {measureJavascript}=await import(${JSON.stringify(resolve(web, 'scripts/browser-javascript-measurement.mjs'))});
const name=${JSON.stringify(scenario)},variant=${JSON.stringify(variant)};
const paths={landing:'/',guide:'/guides',legal:'/terms',pricing:'/pricing'};
const texts={landing:'受講生の質問に、',guide:'動画講座の質問対応ガイド',legal:'利用規約',pricing:'1,480'};
const ready=async page=>{
  await page.waitForFunction(text=>document.body?.textContent?.includes(text),texts[name]);
  if(variant==='control'){
    await page.waitForFunction(name=>performance.getEntriesByName('videoq:page:'+name+':ready').length>0,name);
    await page.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>new URL(r.name).pathname==='/api/auth/get-session'));
  }
  if(name==='landing')await page.waitForSelector('.lp-free-limits');
};
const article=async page=>{await page.click('main a[href="/guides/online-course-questions"]',{label:'Read course question guide',timeout:15000});await page.waitForURL('**/guides/online-course-questions');if(variant==='native')await page.waitForLoadState('load',{timeout:45000});await page.waitForFunction(()=>document.body.textContent.includes('動画講座の質問対応をAIで軽くする方法'));};
const interval=target=>async page=>{
  if(variant==='native'){
    await page.click('label[for="pricing-'+target+'"]',{label:target==='year'?'Show yearly pricing':'Show monthly pricing'});
    await page.waitForFunction(value=>document.getElementById('pricing-'+value)?.checked&&getComputedStyle(document.querySelector('[data-pricing-period="'+value+'"]')).display!=='none'&&new URLSearchParams(location.search).get('interval')===value,target);
  }else{
    await page.click('loc=role:button[name="'+(target==='year'?'年額':'月額')+'"]',{label:target==='year'?'Show yearly pricing':'Show monthly pricing'});
    await page.waitForFunction(text=>document.body?.textContent?.includes(text),target==='year'?'14,800':'1,480');
  }
};
const interactions=name==='pricing'?[{name:'show-yearly-pricing',run:interval('year')},{name:'show-monthly-pricing',run:interval('month')}]
  :name==='legal'?[{name:'focus-privacy-navigation',run:async page=>{await page.focus('footer a[href="/privacy"]');await page.waitForFunction(()=>document.activeElement?.getAttribute('href')==='/privacy');}}]
  :[{name:'read-course-guide',run:article}];
const fs=await import('node:fs/promises');const{gzipSync}=await import('node:zlib');
const output=${JSON.stringify(resolve(web, '../../docs/validation/static-public-2026-11-29'))}+'/browser-'+name+'-'+variant+'.json.gz';
const report=await measureJavascript(page,{navigationTimeoutMs:45000,onSample:async(sample,runs)=>{await fs.writeFile(output+'.partial',gzipSync(JSON.stringify({source:${JSON.stringify(metadata)},runs})));console.log({scenario:name,variant,repetition:sample.repetition,cache:sample.cache});},baseUrl:${JSON.stringify(origins[variant])},path:paths[name],repetitions:3,ready,interactions,fixtureTelemetry:true,resetFixture:false});
report.source=${JSON.stringify(metadata)};
report.variant=variant;report.scenario=name;
await fs.writeFile(output,gzipSync(JSON.stringify(report,null,2)+'\\n',{level:9}));
await fs.rm(output+'.partial',{force:true});
const errors=report.runs.flatMap(r=>[...r.observers.errors,...r.operations.flatMap(o=>o.after.observers.errors)]).filter(Boolean);
if(errors.length)throw Error(JSON.stringify(errors));
console.log({variant,scenario:name,output,samples:report.runs.length,operations:report.runs.reduce((n,r)=>n+r.operations.length,0)});
`;
const result = spawnSync('ego-browser', ['nodejs', '-e', source], { stdio: 'inherit' });
if (result.error || result.status !== 0) throw result.error ?? new Error('Public measurement failed');
