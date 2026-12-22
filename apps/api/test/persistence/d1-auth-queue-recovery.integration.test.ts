import {requestBodyText} from '../helpers/request-body';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {describe,it,expect,vi} from 'vitest';
import pg from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {generateDrizzleJson,generateMigration} from 'drizzle-kit/api';
import {PostgresSaver} from '@langchain/langgraph-checkpoint-postgres';
import {loginFixture} from '../helpers/login-fixture';
import {exportJWK,generateKeyPair,SignJWT} from 'jose';
import * as schema from '../../src/db/schema';
import {createAuth} from '../../src/persistence/postgres/auth';
import {createD1Auth} from '../../src/persistence/d1/auth';
import {createD1JobRepository} from '../../src/persistence/d1/job-repository';
import {createPostgresJobRepository} from '../../src/persistence/postgres/job-repository';
import {createPostgresExternalTaskRepository} from '../../src/persistence/postgres/external-task-repository';
import type {Bindings} from '../../src/types/bindings';
import {loadMigrationSnapshot} from '../../scripts/d1-migration-manifest';
import {buildMigrationManifest,convertMigrationValue,quoteMigrationIdentifier as q} from '../../scripts/migrations/d1/manifest';
import {restorePostwriteSnapshot,type RecoveryRows} from '../../scripts/migrations/d1/postwrite-recovery';
import {createD1Fixture} from './d1-fixture';
const url=process.env.PERSISTENCE_TEST_DATABASE_URL;
const base='https://recovery-auth.example.test';
const cookie=(r:Response)=>r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ');
describe.skipIf(!url)('authentication and job continuity across PG/D1/PG',()=>{
 it('keeps secure sessions and encrypted Google credentials, resumes failed jobs and suppresses completed deliveries',async()=>{
  const client=new pg.Client({connectionString:url}),name='recovery_'+randomUUID().replaceAll('-',''),chat=name+'_chat',fixture=await createD1Fixture(),saver=PostgresSaver.fromConnString(url!,{schema:chat});
  const pool=new pg.Pool({connectionString:url,options:'-c search_path='+name+',public',max:4});let created=false;
  const env={ENVIRONMENT:'production',DEPLOYMENT_EDITION:'cloud',PERSISTENCE_BACKEND:'postgres',MIGRATION_ALLOW_CLOUD_POSTGRES:'true',BETTER_AUTH_URL:base,FRONTEND_URL:base,CORS_ALLOW_ORIGIN:base,BETTER_AUTH_SECRET:'synthetic-continuity-secret-012345678901234567890123',GOOGLE_CLIENT_ID:'synthetic-google-client',GOOGLE_CLIENT_SECRET:'synthetic-google-secret',DATABASE_POOL:pool} as Bindings;
  try{
   await client.connect();await client.query('CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public');await client.query('CREATE SCHEMA '+q(name));created=true;await client.query('SET search_path TO '+q(name)+',public');await client.query((await generateMigration(generateDrizzleJson({}),generateDrizzleJson(schema))).map(s=>s.replaceAll('"public".','')).join('\n'));await saver.setup();
   const db=drizzle(client),owner='continuity-owner';await db.insert(schema.users).values({id:owner,username:'continuity-owner',email:'continuity@gmail.com',emailVerified:true,isOverQuota:false,usedAiAnswers:0,usedProcessingSeconds:0,usedStorageBytes:0});
   const postgres=()=>createAuth(env,drizzle(pool),'browser'),signIn=await loginFixture(postgres(),'continuity@gmail.com');expect(signIn.status).toBe(200);
   const originalCookie=cookie(signIn);expect(signIn.headers.getSetCookie().some(s=>s.includes('session_token=')&&/;\s*Secure/i.test(s)&&/;\s*HttpOnly/i.test(s)&&/SameSite=Lax/i.test(s))).toBe(true);
   const manifest=buildMigrationManifest(await loadMigrationSnapshot(resolve('drizzle')),await loadMigrationSnapshot(resolve('drizzle-d1'))),d1=fixture.database;
   for(const n of manifest.target_insert_order){const table=manifest.tables.find(t=>t.target&&t.source===n);if(!table)continue;const columns=table.columns,expressions=columns.map(c=>(c.source_type==='text[]'?'to_json('+q(c.name)+')':q(c.name))+'::text AS '+q(c.name));const source=(await client.query('SELECT '+expressions.join(',')+' FROM '+q(name)+'.'+q(n))).rows;for(const r of source){const values=columns.map(c=>convertMigrationValue(r[c.name],c.conversion!,c.nullable));await d1.prepare('INSERT INTO '+q(n)+' ('+columns.map(c=>q(c.name)).join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')').bind(...values).run();}}
   const cloudEnv={...env,DEPLOYMENT_EDITION:'cloud',PERSISTENCE_BACKEND:'d1',MIGRATION_ALLOW_CLOUD_POSTGRES:undefined,DB:d1,DATABASE_POOL:undefined} as Bindings,cloud=createD1Auth(cloudEnv,d1,'browser');const session=async(auth:ReturnType<typeof postgres>,cookies:string)=>auth.api.getSession({headers:new Headers({cookie:cookies}),query:{disableCookieCache:true,disableRefresh:true}});
   expect((await session(cloud,originalCookie))?.user.id).toBe(owner);expect(await session(createD1Auth({...cloudEnv,BETTER_AUTH_SECRET:'a-different-synthetic-secret-012345678901234567890'},d1,'browser'),originalCookie)).toBeNull();
   // Real verifier and DB adapters; only Google's remote token/JWKS service is synthetic.
   const keys=await generateKeyPair('RS256',{extractable:true}),kid=randomUUID(),jwk={...await exportJWK(keys.publicKey),kid,alg:'RS256',use:'sig'};const exchange:{token?:Record<string,unknown>;grant:string}={grant:'authorization_code'};let exchanges=0;
   vi.stubGlobal('fetch',vi.fn(async(input:string|URL|Request,init?:RequestInit)=>{const target=input instanceof Request?input.url:String(input);if(target==='https://www.googleapis.com/oauth2/v3/certs')return Response.json({keys:[jwk]});if(target==='https://oauth2.googleapis.com/token'&&exchange.token){const params=new URLSearchParams(requestBodyText(init?.body));expect(params.get('grant_type')).toBe(exchange.grant);if(exchange.grant==='authorization_code')expect(params.get('code_verifier')).toBeTruthy();else expect(params.get('refresh_token')).toBe('synthetic-google-refresh');exchanges++;return Response.json(exchange.token);}throw Error('Unexpected outbound request in isolated auth test');}));
   const start=await cloud.handler(new Request(base+'/api/auth/sign-in/social',{method:'POST',headers:{origin:base,'content-type':'application/json'},body:JSON.stringify({provider:'google',callbackURL:base+'/settings'})}));expect(start.status).toBe(200);const authorization=new URL((await start.json()).url),nonce=authorization.searchParams.get('nonce'),now=Math.floor(Date.now()/1000);
   exchange.token={access_token:'synthetic-google-access',refresh_token:'synthetic-google-refresh',token_type:'Bearer',expires_in:3600,scope:'openid email profile',id_token:await new SignJWT({iss:'https://accounts.google.com',aud:env.GOOGLE_CLIENT_ID,sub:'synthetic-google-subject',email:'continuity@gmail.com',email_verified:true,name:'Continuity owner',iat:now,exp:now+300,...(nonce?{nonce}:{})}).setProtectedHeader({alg:'RS256',kid}).sign(keys.privateKey)};
   const callback=await cloud.handler(new Request(base+'/api/auth/callback/google?code=synthetic-code&state='+authorization.searchParams.get('state'),{headers:{cookie:cookie(start)}}));expect(callback.status).toBe(302);expect(callback.headers.get('location')).toBe(base+'/settings');expect(exchanges).toBe(1);const googleCookie=cookie(callback);expect((await session(cloud,googleCookie))?.user.id).toBe(owner);
   const encrypted=await d1.prepare("SELECT id,access_token,refresh_token FROM account WHERE provider_id='google'").first<{id:string;access_token:string;refresh_token:string}>();expect(encrypted).toBeTruthy();expect(encrypted!.access_token).not.toContain('synthetic-google-access');expect(encrypted!.refresh_token).not.toContain('synthetic-google-refresh');
   const jobs=createD1JobRepository(d1),identity={jobId:'completed-before-recovery',jobType:'transcribe',payloadSha256:'a'.repeat(64)},retry={...identity,jobId:'failed-before-recovery'};const done=await jobs.claim(identity),failed=await jobs.claim(retry);if(done.status!=='claimed'||failed.status!=='claimed')throw Error('Expected owned leases');expect(await jobs.complete(identity.jobId,done.leaseToken)).toBe(true);expect(await jobs.fail(retry.jobId,failed.leaseToken,'TRANSIENT')).toBe(true);
   await d1.prepare("INSERT INTO external_tasks(id,kind,payload,dedupe_key,attempts,completed_at) VALUES(1,'sqs_job',?,'job:completed-before-recovery',1,'2026-11-15T00:00:00.000Z')").bind(JSON.stringify({message:{job_id:identity.jobId}})).run();
   const rows=Object.fromEntries(await Promise.all(manifest.target_insert_order.map(async n=>[n,(await d1.prepare('SELECT * FROM '+q(n)).all()).results]))) as RecoveryRows;const states=(await d1.prepare('SELECT name,CAST(seq AS TEXT) seq FROM sqlite_sequence').all<{name:string;seq:string}>()).results,high=Object.fromEntries(manifest.target_insert_order.map(n=>[n,states.find(s=>s.name===n)?.seq??'0']));
   await restorePostwriteSnapshot({client,schema:name,checkpointSchema:chat,manifest,rows,vectors:[],writersFenced:true,sequenceHighWater:high});const restored=postgres();expect((await session(restored,originalCookie))?.user.id).toBe(owner);expect((await session(restored,googleCookie))?.user.id).toBe(owner);
   const access=await restored.handler(new Request(base+'/api/auth/get-access-token',{method:'POST',headers:{origin:base,'content-type':'application/json',cookie:googleCookie},body:JSON.stringify({accountId:encrypted!.id})}));expect(access.status).toBe(200);expect((await access.json()).accessToken).toBe('synthetic-google-access');
   exchange.grant='refresh_token';exchange.token={access_token:'synthetic-rotated-access',refresh_token:'synthetic-rotated-refresh',token_type:'Bearer',expires_in:3600};
   const refreshed=await restored.handler(new Request(base+'/api/auth/refresh-token',{method:'POST',headers:{origin:base,'content-type':'application/json',cookie:googleCookie},body:JSON.stringify({accountId:encrypted!.id})}));expect(refreshed.status).toBe(200);expect((await refreshed.json()).accessToken).toBe('synthetic-rotated-access');expect(exchanges).toBe(2);const rotated=(await client.query<{access_token:string;refresh_token:string}>('SELECT access_token,refresh_token FROM '+q(name)+'.account WHERE id=$1',[encrypted!.id])).rows[0];expect(rotated.access_token).not.toContain('synthetic-rotated-access');expect(rotated.refresh_token).not.toContain('synthetic-rotated-refresh');
   const pgJobs=createPostgresJobRepository(env);expect(await pgJobs.claim(identity)).toEqual({status:'completed'});expect(await pgJobs.complete(retry.jobId,failed.leaseToken)).toBe(false);const reclaimed=await pgJobs.claim(retry);if(reclaimed.status!=='claimed')throw Error('Expected retry lease');expect(reclaimed.leaseToken).not.toBe(failed.leaseToken);expect(await pgJobs.complete(retry.jobId,reclaimed.leaseToken)).toBe(true);expect(await pgJobs.claim(retry)).toEqual({status:'completed'});expect(await createPostgresExternalTaskRepository(env).claim({limit:10})).toEqual([]);
   const out=await restored.handler(new Request(base+'/api/auth/sign-out',{method:'POST',headers:{origin:base,'content-type':'application/json',cookie:googleCookie},body:'{}'}));expect(out.status).toBe(200);expect(await session(postgres(),googleCookie)).toBeNull();expect((await session(postgres(),originalCookie))?.user.id).toBe(owner);
  }finally{vi.unstubAllGlobals();await saver.end();await pool.end();if(created){await client.query('DROP SCHEMA '+q(chat)+' CASCADE');await client.query('DROP SCHEMA '+q(name)+' CASCADE');}await client.end();await fixture.dispose();}
 },90000);
});
