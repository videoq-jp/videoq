const {test}=require('node:test');
const assert=require('node:assert/strict');
const {signInWithMagicLink,verifyMagicLinkLoginPage}=require('./operations-magic-link.cjs');

test('failed issuance or mismatched sessions never return an operator cookie',async()=>{
 const user={id:'expected',email:'expected@example.invalid'};
 await assert.rejects(()=>signInWithMagicLink({user,issue:async()=>{throw Error('UNPROVEN_IDENTITY');},request:()=>assert.fail('No request after failed identity proof')}),/UNPROVEN_IDENTITY/);
 for(const [response,message] of [
  [new Response('expired',{status:302}),/OPERATOR_SIGN_IN_FAILED/],
  [Response.json({user:{id:'other',email:user.email}},{headers:{'set-cookie':'better-auth.session_token=private'}}),/OPERATOR_SESSION_IDENTITY_MISMATCH/],
  [Response.json({user}),/OPERATOR_SESSION_MISSING/],
 ])await assert.rejects(()=>signInWithMagicLink({user,issue:async()=>{},request:async()=>response}),message);
});

test('the public smoke expects an email login and rejects the retired password form',async()=>{
 const page=(email,password)=>({locator:selector=>({count:async()=>selector.includes('email')?email:password})});
 await verifyMagicLinkLoginPage(page(1,0));
 for(const fixture of [page(0,1),page(1,1),page(0,0)])await assert.rejects(()=>verifyMagicLinkLoginPage(fixture),/Login UI failed/);
});

test('throttling waits for Retry-After and issues a fresh token before retrying',async()=>{
 const user={id:'expected',email:'expected@example.invalid'},events=[],tokens=[],digests=[];
 let first;
 const cookie=await signInWithMagicLink({user,
  issue:async digest=>{events.push('issue');digests.push(digest);},
  sleep:async ms=>{events.push('wait');assert.equal(ms,60000);assert.equal(first.body.locked,false);},
  request:async path=>{
   events.push('request');tokens.push(new URL(path,'https://videoq.jp').searchParams.get('token'));
   if(tokens.length===1){first=new Response('throttled',{status:429,headers:{'retry-after':'60'}});return first;}
   return Response.json({user},{headers:{'set-cookie':'better-auth.session_token=private'}});
  },
 });
 assert.equal(cookie,'better-auth.session_token=private');
 assert.deepEqual(events,['issue','request','wait','issue','request']);
 assert.equal(new Set(tokens).size,2);assert.equal(new Set(digests).size,2);
 assert.equal(first.bodyUsed,true);
});

test('persistent throttling is bounded and malformed headers cannot cause a busy loop',async()=>{
 const user={id:'expected',email:'expected@example.invalid'};
 for(const header of ['2','0',null,'invalid','999999999999999999999']){
  let attempts=0;const waits=[];
  await assert.rejects(signInWithMagicLink({user,issue:async()=>{},sleep:async ms=>waits.push(ms),
   request:async()=>{attempts++;return new Response(null,{status:429,headers:header===null?{}:{'retry-after':header}});},
  }),/OPERATOR_SIGN_IN_RATE_LIMITED/);
  assert.equal(attempts,header?.startsWith('999')?1:3);
  assert.deepEqual(waits,header?.startsWith('999')?[]:[header==='2'?2000:header==='0'?1000:60000,header==='2'?2000:header==='0'?1000:60000]);
 }
});
