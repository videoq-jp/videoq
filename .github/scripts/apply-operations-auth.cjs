// Runs with the existing migration login, never administration credentials.
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
async function applyOperationsAuth(client,sql=readFileSync(join(__dirname,'../../infra/sql/operations-auth.sql'),'utf8')) {
 await client.query('BEGIN');
 try {
  await client.query('SELECT pg_advisory_xact_lock(996, 2)');
  await client.query(sql);
  await client.query('COMMIT');
 } catch(error) {await client.query('ROLLBACK');throw error;}
}
module.exports={applyOperationsAuth};
if(require.main===module) (async()=>{
 const {createRequire}=require('node:module');
 const {Client}=createRequire(join(__dirname,'../operations-tools/package.json'))('pg');
 const client=new Client({connectionString:process.env.DATABASE_URL});
 try {await client.connect();await applyOperationsAuth(client);console.log('Scoped operations authentication applied');}
 finally {await client.end();}
})().catch(()=>{console.error('OPERATIONS_AUTH_MIGRATION_FAILED');process.exitCode=1;});
