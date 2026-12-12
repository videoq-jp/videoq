/**
 * Operator command: re-encrypt D1-stored user/server secrets from
 * USER_SECRET_ENCRYPTION_KEY_PREVIOUS to USER_SECRET_ENCRYPTION_KEY.
 *
 *   npm run db:d1:rotate-user-secrets -- --mode dry-run --keys <private.json> \
 *     --account-id <id> --database-name videoq-prod-db --database-id <uuid>
 *   ... --mode apply --confirm-database <uuid>
 *
 * The keys file must be an operator-owned 0600 regular file containing
 * {"current":"<base64url>","previous":"<base64url>"}. Output is counts only;
 * key material, ciphertext and plaintext are never printed.
 */
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {z} from 'zod';
import {readPrivateInput} from './migrations/d1/private-input';
import {hasSecretEncryptionKey} from '../src/lib/secret-encryption';
import {rotateStoredSecrets,type RotationDatabase,type RotationKeyEnv,type RotationReport} from '../src/lib/secret-rotation';

const keysSchema=z.object({current:z.string().min(1),previous:z.string().min(1)}).strict();
const flags=['--mode','--keys','--account-id','--database-name','--database-id','--confirm-database'] as const;
const fail=(message:string):never=>{throw new Error(message);};

export type RotationOptions={mode:'dry-run'|'apply';keys:string;accountId:string;databaseName:string;databaseId:string;confirmDatabase?:string};

export function parseArgs(args:string[]):RotationOptions{
 const options=new Map<string,string>();
 for(let i=0;i<args.length;i+=2){
  if(!(flags as readonly string[]).includes(args[i])||options.has(args[i])||!args[i+1]||args[i+1].startsWith('--'))fail('Invalid rotation arguments.');
  options.set(args[i],args[i+1]);
 }
 const mode=options.get('--mode');
 if(mode!=='dry-run'&&mode!=='apply')fail('--mode must be dry-run or apply.');
 for(const flag of ['--keys','--account-id','--database-name','--database-id'])if(!options.has(flag))fail(`${flag} is required.`);
 const databaseId=z.uuid().parse(options.get('--database-id'));
 if(mode==='apply'&&options.get('--confirm-database')!==databaseId)fail('apply requires --confirm-database equal to --database-id.');
 if(mode==='dry-run'&&options.has('--confirm-database'))fail('--confirm-database is only valid with apply.');
 return {mode:mode as RotationOptions['mode'],keys:resolve(options.get('--keys')!),accountId:z.string().regex(/^[a-f0-9]{32}$/).parse(options.get('--account-id')),
  databaseName:z.string().regex(/^[a-z0-9-]{1,80}$/).parse(options.get('--database-name')),databaseId,confirmDatabase:options.get('--confirm-database')};
}

export async function loadRotationKeys(path:string):Promise<RotationKeyEnv>{
 const parsed=keysSchema.safeParse(JSON.parse((await readPrivateInput(path,4096)).toString('utf8')));
 if(!parsed.success)fail('Keys file must contain only "current" and "previous".');
 const env={USER_SECRET_ENCRYPTION_KEY:parsed.data!.current.trim(),USER_SECRET_ENCRYPTION_KEY_PREVIOUS:parsed.data!.previous.trim()};
 if(!hasSecretEncryptionKey(env)||!hasSecretEncryptionKey({USER_SECRET_ENCRYPTION_KEY:env.USER_SECRET_ENCRYPTION_KEY_PREVIOUS}))fail('Both keys must encode 32 bytes as base64url.');
 if(env.USER_SECRET_ENCRYPTION_KEY===env.USER_SECRET_ENCRYPTION_KEY_PREVIOUS)fail('current and previous keys must differ.');
 return env;
}

export async function runRotation(db:RotationDatabase,keys:RotationKeyEnv,mode:RotationOptions['mode']):Promise<RotationReport>{
 return rotateStoredSecrets(db,keys,{dryRun:mode==='dry-run'});
}

export async function main(args=process.argv.slice(2)){
 const options=parseArgs(args);
 const keys=await loadRotationKeys(options.keys);
 const directory=await mkdtemp(join(tmpdir(),'videoq-secret-rotation-'));
 try{
  const configPath=join(directory,'wrangler.json');
  await writeFile(join(directory,'worker.js'),"export default {fetch(){return new Response(null,{status:404})}};",{mode:0o600});
  await writeFile(configPath,JSON.stringify({name:'videoq-secret-rotation-operator',account_id:options.accountId,main:join(directory,'worker.js'),compatibility_date:'2026-11-14',workers_dev:false,preview_urls:false,routes:[],
   d1_databases:[{binding:'DB',database_name:options.databaseName,database_id:options.databaseId,remote:true}]}),{mode:0o600});
  const {getPlatformProxy}=await import('wrangler');
  const proxy=await getPlatformProxy<{DB:RotationDatabase}>({configPath,envFiles:[],persist:false,remoteBindings:true});
  try{
   const report=await runRotation(proxy.env.DB,keys,options.mode);
   console.info(JSON.stringify({...report,databaseName:options.databaseName},null,2));
   // apply: non-zero until every row is on the current key; dry-run: report only.
   if(options.mode==='apply'&&report.remainingPrevious>0)process.exitCode=2;
  }finally{await proxy.dispose();}
 }finally{await rm(directory,{recursive:true,force:true});}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{await main();}catch(error){
  // Only our own fixed messages are shown; library errors could echo inputs.
  const message=error instanceof Error&&/^(Invalid rotation|--|apply requires|Keys file|Both keys|current and previous|Private )/.test(error.message)?error.message:'Secret rotation failed.';
  console.error(message);process.exitCode=1;
 }
}
