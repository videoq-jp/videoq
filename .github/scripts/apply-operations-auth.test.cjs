const {test}=require('node:test');
const assert=require('node:assert/strict');
const {applyOperationsAuth}=require('./apply-operations-auth.cjs');
test('scoped DDL commits atomically and rolls back errors before callers continue',async()=>{
 for(const fail of [false,true]){
  const calls=[];
  const db={query:async sql=>{calls.push(sql);if(sql==='DDL'&&fail)throw Error('DDL_FAILED');}};
  if(fail)await assert.rejects(applyOperationsAuth(db,'DDL'),/DDL_FAILED/);
  else await applyOperationsAuth(db,'DDL');
  assert.deepEqual(calls,['BEGIN','SELECT pg_advisory_xact_lock(996, 2)','DDL',fail?'ROLLBACK':'COMMIT']);
 }
});
