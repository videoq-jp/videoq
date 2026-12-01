import pathlib,subprocess,os,json,platform,time
out=pathlib.Path('evidence');out.mkdir(exist_ok=True)
ledger={'limit':1,'reserved':1,'started':1,'run_id':os.environ['GITHUB_RUN_ID'],'run_attempt':os.environ['GITHUB_RUN_ATTEMPT'],'workflow_sha':os.environ['GITHUB_SHA'],'source_sha':'c5b261f3fee9b3d0a17a2d02a18a629d57fb5ea5','load':'single selected test, one worker; NOT original two-worker suite'}
(out/'ledger.json').write_text(json.dumps(ledger,indent=2)+'\n')
versions={'os':platform.platform(),'architecture':platform.machine(),'node':subprocess.check_output(['node','--version']).decode().strip(),'npm':subprocess.check_output(['npm','--version']).decode().strip()}
(out/'runtime.json').write_text(json.dumps(versions,indent=2)+'\n')
assert versions['node']=='v26.14.0' and versions['npm']=='12.2.3' and versions['architecture']=='x86_64'
env=os.environ.copy();env['ITEM71_PHASE_PATH']=str((out/'phases.jsonl').resolve())
command=['npm','run','test:unit','--workspace','@videoq/api','--','--maxWorkers=1','test/persistence/d1-common-import.integration.test.ts','-t','imports both model spaces with durable tasks and independent publication heads']
begin=time.monotonic()
try:
 result=subprocess.run(command,cwd='source',env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=120)
 # Raw test output is discarded, not persisted: assertions can contain row values.
 text=result.stdout.decode(errors='replace');status='PASS' if result.returncode==0 else 'FAIL'
 summary={'status':status,'exit_code':result.returncode,'wall_ms':round((time.monotonic()-begin)*1000),'timeout_5000_reported':'Test timed out in 5000ms' in text,'filter_matched':('1 passed' in text or '1 failed' in text)}
except subprocess.TimeoutExpired:
 summary={'status':'HARNESS_TIMEOUT','wall_ms':round((time.monotonic()-begin)*1000)}
(out/'result.json').write_text(json.dumps(summary,indent=2)+'\n');print(json.dumps(summary))
raise SystemExit(0 if summary['status']=='PASS' and summary.get('filter_matched') else 1)
