import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {applicationUrl,acceptanceOrigin} from './io-boundary.mjs';

// Only the fixed disposable fixture owner can receive an operator login.
export async function signInFixture({sql,fetcher=fetch}) {
 const token=randomBytes(32).toString('base64url');
 const digest=createHash('sha256').update(token).digest('base64url');
 const result=await sql(`INSERT INTO verification(id,identifier,value,expires_at)
  SELECT ?,?,json_object('type','magic-link','email',email),strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 minute')
  FROM users WHERE id='owner' AND email='acceptance@example.test' AND role='admin' RETURNING id`,[randomUUID(),'magic-link:'+digest]);
 if(result.results?.length!==1)throw Error('ACCEPTANCE_OWNER_REQUIRED');
 const response=await fetcher(applicationUrl('/api/auth/magic-link/verify?'+new URLSearchParams({token})),{
  method:'GET',redirect:'error',signal:AbortSignal.timeout(30000),headers:{origin:acceptanceOrigin},
 });
 if(response.status!==200){await response.body?.cancel();throw Error('ACCEPTANCE_SIGN_IN_FAILED');}
 const body=await response.json();
 if(body?.user?.id!=='owner'||body.user.email!=='acceptance@example.test'||body.user.role!=='admin')throw Error('ACCEPTANCE_SESSION_MISMATCH');
 const cookies=response.headers.getSetCookie();
 const cookie=cookies.map(value=>value.split(';',1)[0]).join('; ');
 if(!cookie.includes('session_token='))throw Error('ACCEPTANCE_SESSION_MISSING');
 return {cookie,status:response.status,cookieFlags:cookies.every(value=>value.includes('HttpOnly'))};
}
