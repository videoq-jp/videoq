import {beforeEach,expect,it,vi} from 'vitest';
import {createHash} from 'node:crypto';
import {memoryAdapter} from 'better-auth/adapters/memory';
import {createAuthWithPersistence} from '../src/lib/auth';
import {sendMail} from '../src/lib/mail';
import type {Bindings} from '../src/types/bindings';
import {signInWithMagicLink} from '../../../.github/scripts/operations-magic-link.cjs';
vi.mock('../src/lib/mail',()=>({sendMail:vi.fn()}));
beforeEach(()=>vi.clearAllMocks());

it('authenticates operations with the production magic-link configuration and consumes the token once',async()=>{
 const base='https://videoq.jp',now=new Date();
 const user={id:crypto.randomUUID(),email:'operator@example.invalid',name:'Operator',username:'operator',emailVerified:true,banned:false,role:'user',createdAt:now,updatedAt:now};
 const data={user:[user],account:[],session:[],verification:[]};
 const env={ENVIRONMENT:'production',BETTER_AUTH_URL:base,FRONTEND_URL:base,CORS_ALLOW_ORIGIN:base,
  BETTER_AUTH_SECRET:'isolated-operations-magic-link-secret-0123456789'} as Bindings;
 const auth=createAuthWithPersistence(env,{adapter:memoryAdapter(data),usernameExists:()=>Promise.resolve(false)},'browser');
 const context=await auth.$context;
 let verificationUrl=new URL(base);
 const cookie=await signInWithMagicLink({user,
  issue:async(digest:string)=>{
   await context.internalAdapter.createVerificationValue({identifier:'magic-link:'+digest,
    value:JSON.stringify({type:'magic-link',email:user.email}),expiresAt:new Date(Date.now()+60000)});
  },
  request:async(path:string,options:RequestInit)=>{
   verificationUrl=new URL(path,base);
   expect(verificationUrl.pathname).toBe('/api/auth/magic-link/verify');
   expect(verificationUrl.searchParams.has('callbackURL')).toBe(false);
   const token=verificationUrl.searchParams.get('token')!;
   expect(JSON.stringify(data.verification)).not.toContain(token);
   expect(JSON.stringify(data.verification)).toContain('magic-link:'+createHash('sha256').update(token).digest('base64url'));
   return auth.handler(new Request(verificationUrl,options));
  }});
 expect(cookie).toContain('session_token=');
 expect(data.session).toHaveLength(1);expect(data.account).toHaveLength(0);expect(data.verification).toHaveLength(0);
 const session=await auth.api.getSession({headers:new Headers({cookie})});
 expect(session?.user.id).toBe(user.id);
 const replay=await auth.handler(new Request(verificationUrl));
 expect(replay.status).toBe(302);expect(replay.headers.get('location')).toContain('INVALID_TOKEN');
 expect(data.session).toHaveLength(1);expect(sendMail).not.toHaveBeenCalled();
});


it('logs in all ten stale smoke users and the new user through the real verifier rate limit',async()=>{
 vi.useFakeTimers({toFake:['Date']});
 try {
  const base='https://videoq.jp',now=new Date();
  const users=Array.from({length:11},(_,i)=>({id:crypto.randomUUID(),email:`operator-${i}@example.invalid`,
   name:'Operator',username:`operator${i}`,emailVerified:true,banned:false,role:'user',createdAt:now,updatedAt:now}));
  const data={user:users,account:[],session:[],verification:[]};
  const env={ENVIRONMENT:'production',BETTER_AUTH_URL:base,FRONTEND_URL:base,CORS_ALLOW_ORIGIN:base,
   BETTER_AUTH_SECRET:'isolated-operations-magic-link-secret-0123456789'} as Bindings;
  const auth=createAuthWithPersistence(env,{adapter:memoryAdapter(data),usernameExists:()=>Promise.resolve(false)},'browser');
  const context=await auth.$context;
  const statuses:number[]=[],waits:number[]=[];
  for(const user of users){
   const cookie=await signInWithMagicLink({user,
    issue:async(digest:string)=>{
     await context.internalAdapter.createVerificationValue({identifier:'magic-link:'+digest,
      value:JSON.stringify({type:'magic-link',email:user.email}),expiresAt:new Date(Date.now()+60000)});
    },
    request:async(path:string,options:RequestInit)=>{
     const headers=new Headers(options.headers);headers.set('cf-connecting-ip','192.0.2.71');
     const response=await auth.handler(new Request(new URL(path,base),{...options,headers}));
     statuses.push(response.status);return response;
    },
    sleep:async(ms:number)=>{waits.push(ms);vi.setSystemTime(Date.now()+ms+1);},
   });
   const session=await auth.api.getSession({headers:new Headers({cookie})});
   expect(session?.user.id).toBe(user.id);
  }
  expect(statuses.filter(status=>status===200)).toHaveLength(11);
  expect(statuses.filter(status=>status===429)).toHaveLength(2);
  expect(waits).toEqual([60000,60000]);
  expect(data.session).toHaveLength(11);
  expect(sendMail).not.toHaveBeenCalled();
 }finally{vi.useRealTimers();}
});
