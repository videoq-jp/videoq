const {test}=await import(process.env.VITEST==='true'?'vitest':'node:test');
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {signInFixture} from './sign-in.mjs';
import {acceptanceOrigin} from './io-boundary.mjs';
test('fixture login issues a hashed short-lived link only for its fixed admin',async()=>{
 const db=new DatabaseSync(':memory:');
 try {
  db.exec(`CREATE TABLE users(id TEXT,email TEXT,role TEXT);CREATE TABLE verification(id TEXT,identifier TEXT,value TEXT,expires_at TEXT);
   INSERT INTO users VALUES('owner','acceptance@example.test','admin');`);
  const sql=async(query,params)=>({results:db.prepare(query).all(...params)});
  const result=await signInFixture({sql,fetcher:async(url,options)=>{
   const parsed=new URL(url);assert.equal(parsed.origin,acceptanceOrigin);assert.equal(parsed.pathname,'/api/auth/magic-link/verify');assert.equal(options.redirect,'error');
   const row=db.prepare('SELECT * FROM verification').get();
   assert.equal(row.identifier,'magic-link:'+createHash('sha256').update(parsed.searchParams.get('token')).digest('base64url'));
   assert.deepEqual(JSON.parse(row.value),{type:'magic-link',email:'acceptance@example.test'});
   assert.ok(new Date(row.expires_at).getTime()-Date.now()<=60000);
   return Response.json({user:{id:'owner',email:'acceptance@example.test',role:'admin'}},{headers:{'set-cookie':'better-auth.session_token=private; HttpOnly'}});
  }});
  assert.equal(result.cookie,'better-auth.session_token=private');
  db.exec("UPDATE users SET email='customer@example.test'");
  await assert.rejects(signInFixture({sql,fetcher:()=>assert.fail('must not contact auth')}),/OWNER_REQUIRED/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM verification').get().n,1);
 }finally{db.close();}
});
