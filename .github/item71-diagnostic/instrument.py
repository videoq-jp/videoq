import pathlib,shutil,hashlib,json,subprocess
root=pathlib.Path('source');p=root/'apps/api/test/persistence/d1-common-import.integration.test.ts'
s=p.read_text();original=s
def replace(old,new):
 global s
 assert s.count(old)==1, 'diagnostic patch context mismatch'
 s=s.replace(old,new)
s="import {mark,span,observe,stopObserve} from './item71-phase';\n"+s
replace('  source=await isolatedPostgres(url!);target=await createD1Fixture();',"  mark('setup','start');await observe();source=await span('setup.PG',()=>isolatedPostgres(url!));target=await span('setup.D1',()=>createD1Fixture());")
replace('  const client=await source.pool.connect();try{',"  mark('setup.PG.data','start');const client=await source.pool.connect();try{")
replace('  }finally{client.release();}\n });',"  }finally{client.release();mark('setup.PG.data','end');mark('setup','end');}\n });")
replace(' afterEach(async()=>{await target?.dispose();await source?.dispose();await rm(directory,{recursive:true,force:true});});'," afterEach(async()=>{try{await span('cleanup.D1',async()=>{await target?.dispose();});await span('cleanup.PG',async()=>{await source?.dispose();});await span('cleanup.archive',()=>rm(directory,{recursive:true,force:true}));}finally{await stopObserve();mark('cleanup','end');}});")
replace(' const run=(database=target.database)=>importCommonTables(database,path,manifest,{offlineStaging:true,batchRows:1});'," let importNumber=0;const run=(database=target.database)=>span('import'+(++importNumber),()=>importCommonTables(database,path,manifest,{offlineStaging:true,batchRows:1}));")
# Wrap every export identically; assertions and their inputs remain byte-identical.
s=s.replace('await exportPostgresArchive(client,manifest,path,{schema:sourceSchema});',"await span('export',()=>exportPostgresArchive(client,manifest,path,{schema:sourceSchema}));")
start=s.index(" it('imports both model spaces with durable tasks and independent publication heads'")
end=s.index("\n it('resumes after",start)
block=s[start:end]
block=block.replace("  expect((await rows('scenes')))","  mark('assert1','start');expect((await rows('scenes')))")
block=block.replace("  await run();expect(await rows('scene_index_tasks')).toHaveLength(2);","  mark('assert1','end');await run();mark('assert2','start');expect(await rows('scene_index_tasks')).toHaveLength(2);mark('assert2','end');")
s=s[:start]+block+s[end:];p.write_text(s)
shutil.copyfile('.github/item71-diagnostic/phase.ts',p.with_name('item71-phase.ts'))
out=pathlib.Path('evidence');out.mkdir(exist_ok=True)
diff=subprocess.check_output(['git','-C','source','diff','--unified=0','--',str(p.relative_to(root))])
(out/'instrumentation.patch').write_bytes(diff)
hashes={}
for name in ['package-lock.json','.node-version','.github/runtime-versions.json','apps/api/test/persistence/d1-common-import.integration.test.ts','apps/api/test/persistence/d1-fixture.ts','apps/api/test/persistence/isolated-postgres.ts','apps/api/scripts/migrations/d1/import-common.ts']:
 hashes[name]=hashlib.sha256((root/name).read_bytes()).hexdigest()
hashes['original_test']=hashlib.sha256(original.encode()).hexdigest()
(out/'input-hashes.json').write_text(json.dumps(hashes,indent=2)+'\n')
