const {randomBytes,createHash}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {ORIGIN}=require('./production-smoke-policy.cjs');

// The caller's scoped store proves the operator-owned identity. Only the digest
// crosses that boundary; the raw token is consumed by the normal public verifier.
async function signInWithMagicLink({user,issue,request,sleep=delay}) {
 for(let attempt=0;attempt<3;attempt++) {
  // Issue after waiting: operator links expire in one minute, as does the
  // verifier's rate-limit window. Reusing a throttled token can expire it.
  const token=randomBytes(32).toString('base64url');
  await issue(createHash('sha256').update(token).digest('base64url'));
  const response=await request('/api/auth/magic-link/verify?'+new URLSearchParams({token}),{
   method:'GET',headers:{Origin:ORIGIN},
  });
  if(response.status===429) {
   const value=response.headers.get('retry-after');
   const seconds=value&&/^\d+$/.test(value)?Number(value):60;
   await response.body?.cancel();
   // Bound both attempts and waiting. Do not retry other auth failures.
   if(attempt===2||seconds>60)throw Error('OPERATOR_SIGN_IN_RATE_LIMITED');
   await sleep(Math.max(1,seconds)*1000);
   continue;
  }
  if(response.status!==200){await response.body?.cancel();throw Error('OPERATOR_SIGN_IN_FAILED');}
  const result=await response.json();
  if(result?.user?.id!==user.id||result.user.email!==user.email)throw Error('OPERATOR_SESSION_IDENTITY_MISMATCH');
  const cookie=response.headers.getSetCookie().map(value=>value.split(';',1)[0]).join('; ');
  if(!cookie.includes('session_token='))throw Error('OPERATOR_SESSION_MISSING');
  return cookie;
 }
}
async function verifyMagicLinkLoginPage(page) {
 if(await page.locator('input[name="email"][type="email"]').count()!==1||
    await page.locator('input[type="password"]').count()!==0)throw Error('Login UI failed');
}
module.exports={signInWithMagicLink,verifyMagicLinkLoginPage};
