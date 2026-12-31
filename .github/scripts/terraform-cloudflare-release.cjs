'use strict';
// Wrangler builds immutable artifacts; Terraform alone uploads versions and switches traffic.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const {assertPlanFree} = require('./terraform-secret-guard.cjs');
const ACCOUNT = '12daec56fdba43f677f2766ee26a5a39';
const WORKERS = {api:'videoq-api',web:'videoq-web',docs:'videoq-docs',maintenance:'videoq-maintenance-prod','support-mail':'videoq-support-mail'};
// Workers created by Terraform foundation without code. Only these may have their
// first version created from an empty release state; for any other Worker an
// empty state means lost state, and creating a version would bypass review.
const FIRST_RELEASE_WORKERS = new Set(['support-mail']);
function releaseResourceCount(state) {
  return (state.resources || []).filter(resource=>['cloudflare_worker_version','cloudflare_workers_deployment'].includes(resource.type))
    .flatMap(resource=>resource.instances || []).filter(instance=>!instance.deposed).length;
}
// A first release needs an empty state, an allowed Worker and no live deployment.
function isFirstRelease(component, state, liveDeployments) {
  if (releaseResourceCount(state) !== 0) return false;
  if (!FIRST_RELEASE_WORKERS.has(component)) throw Error('TERRAFORM_RELEASE_MUST_HAVE_ONE_CURRENT_VERSION');
  if (!Array.isArray(liveDeployments) || liveDeployments.length !== 0) throw Error('FIRST_RELEASE_REQUIRES_UNDEPLOYED_WORKER');
  return true;
}
function singleReleaseVersion(state) {
  const versions=(state.resources || []).filter(resource=>resource.type==='cloudflare_worker_version')
    .flatMap(resource=>resource.instances || []).filter(instance=>!instance.deposed);
  const version=versions[0]?.attributes;
  if(versions.length!==1 || typeof version?.id!=='string' || !/^[a-zA-Z0-9_-]+$/.test(version.id)) throw Error('TERRAFORM_RELEASE_MUST_HAVE_ONE_CURRENT_VERSION');
  return version;
}
// Terraform must never receive a secret value (#1971, #1972): `text` of a
// cloudflare_worker_version binding is Sensitive but not write-only, so it is
// stored in the plan and the R2 state. Secrets are either inherited from the
// deployed version or bound by reference from Cloudflare Secrets Store, whose
// values are created and rotated outside Terraform.
// Account store "videoq" (created 2026-12-10, #1972). An empty store_id falls
// back to inheriting the deployed Worker secret of the same name.
const SECRETS_STORE = {api:{store_id:'b5ef76e887814f76aedd98a32d23bfd5',secrets:{YOUTUBE_DATA_API_KEY:'VIDEOQ_YOUTUBE_DATA_API_KEY',YOUTUBE_OAUTH_CLIENT_ID:'VIDEOQ_YOUTUBE_OAUTH_CLIENT_ID',YOUTUBE_OAUTH_CLIENT_SECRET:'VIDEOQ_YOUTUBE_OAUTH_CLIENT_SECRET'}},
  // The support mail Worker has no deployed version to inherit secrets from.
  'support-mail':{store_id:'b5ef76e887814f76aedd98a32d23bfd5',secrets:{FORWARD_TO:'VIDEOQ_SUPPORT_MAIL_FORWARD_TO',MAILGUN_API_KEY:'VIDEOQ_SUPPORT_MAIL_MAILGUN_API_KEY'}}};
const SECRET_BINDING_TYPES = new Set(['secret_text','secret_key']);
const SECRET_VALUE_FIELDS = ['text','key_base64','key_jwk'];
function secretsStoreBindings(component, catalog=SECRETS_STORE) {
  const entry=catalog[component];
  if(!entry?.store_id)return [];
  if(!/^[a-f0-9]{32}$/.test(entry.store_id))throw Error('INVALID_SECRETS_STORE_ID');
  return Object.entries(entry.secrets).map(([name,secretName])=>{
    if(!/^[A-Za-z0-9_-]{1,255}$/.test(secretName))throw Error('INVALID_SECRETS_STORE_SECRET_NAME');
    return {type:'secrets_store_secret',name,store_id:entry.store_id,secret_name:secretName};
  });
}
// Fail closed before anything secret-shaped reaches the tfvars file or is applied.
function assertNoSecretValues(bindings, {allowSecretTypes=false}={}) {
  for(const binding of bindings || []) {
    const carries=SECRET_VALUE_FIELDS.some(field=>binding[field] !== undefined && binding[field] !== null);
    if(SECRET_BINDING_TYPES.has(binding.type) && (carries || !allowSecretTypes))throw Error('SECRET_VALUE_MUST_NOT_REACH_TERRAFORM');
    if(binding.type!=='plain_text' && binding.type!=='json' && carries)throw Error('SECRET_VALUE_MUST_NOT_REACH_TERRAFORM');
  }
}
// Plan JSON carries sensitive values in clear; check the proposed versions too.
function assertPlanHasNoSecretValues(plan) {
  for(const resource of plan.resource_changes || []) {
    if(resource.type==='cloudflare_worker_version')assertNoSecretValues(resource.change?.after?.bindings,{allowSecretTypes:true});
  }
}
function releaseVersion(config, settings, versionId, migrationTag, stored=[]) {
  const existing = new Map(settings.bindings.map(binding=>[binding.name,binding]));
  const bindings = new Map();
  const add = binding=>{if(bindings.has(binding.name))throw Error('DUPLICATE_BINDING');bindings.set(binding.name,binding);};
  // A Secrets Store reference replaces a legacy Worker secret of the same name.
  for (const binding of stored) {
    if (existing.has(binding.name) && !['secret_text','secrets_store_secret'].includes(existing.get(binding.name).type)) throw Error('SECRETS_STORE_BINDING_NAME_CONFLICT');
    add(binding);
  }
  for (const binding of settings.bindings) if ((SECRET_BINDING_TYPES.has(binding.type) || binding.type === 'secrets_store_secret') && !bindings.has(binding.name)) add({type:'inherit',name:binding.name,version_id:versionId});
  for (const [name,value] of Object.entries(config.vars || {})) {
    if (bindings.has(name)) throw Error('SECRET_BINDING_CANNOT_BECOME_PLAINTEXT');
    add(typeof value === 'string' ? {type:'plain_text',name,text:value} : {type:'json',name,json:JSON.stringify(value)});
  }
  for (const binding of config.d1_databases || []) add({type:'d1',name:binding.binding,id:binding.database_id});
  for (const binding of config.r2_buckets || []) add({type:'r2_bucket',name:binding.binding,bucket_name:binding.bucket_name});
  for (const binding of config.vectorize || []) add({type:'vectorize',name:binding.binding,index_name:binding.index_name});
  for (const binding of config.queues?.producers || []) add({type:'queue',name:binding.binding,queue_name:binding.queue,...(binding.delivery_delay !== undefined ? {delivery_delay:binding.delivery_delay}: {})});
  for (const binding of config.workflows || []) add({type:'workflow',name:binding.binding,workflow_name:binding.name,class_name:binding.class_name,...(binding.script_name ? {script_name:binding.script_name}:{})});
  for (const binding of config.durable_objects?.bindings || []) {
    const current=existing.get(binding.name);
    if (current?.type !== 'durable_object_namespace' || current.class_name !== binding.class_name || !current.namespace_id) throw Error('DURABLE_OBJECT_MIGRATION_REQUIRES_REVIEWED_TERRAFORM_CHANGE');
    add({type:'durable_object_namespace',name:binding.name,class_name:binding.class_name,namespace_id:current.namespace_id,...(binding.script_name ? {script_name:binding.script_name}:{})});
  }
  if (config.ai) add({type:'ai',name:config.ai.binding});
  if (config.assets?.binding) add({type:'assets',name:config.assets.binding});
  // cloudflare_worker_version 5.29.0: service and version_metadata bindings.
  for (const binding of config.services || []) {
    if (!binding.binding || !binding.service) throw Error('INVALID_SERVICE_BINDING');
    add({type:'service',name:binding.binding,service:binding.service,
      ...(binding.environment ? {environment:binding.environment}:{}),
      ...(binding.entrypoint ? {entrypoint:binding.entrypoint}:{})});
  }
  if (config.version_metadata) add({type:'version_metadata',name:config.version_metadata.binding});
  // cloudflare_worker_version 5.29.0: send_email with optional sender/destination restrictions.
  for (const binding of config.send_email || []) {
    const addresses = value => value === undefined || (Array.isArray(value) && value.length > 0 && value.every(item => typeof item === 'string' && item.length > 0));
    if (typeof binding.name !== 'string' || !binding.name || !addresses(binding.allowed_sender_addresses) || !addresses(binding.allowed_destination_addresses)
      || (binding.destination_address !== undefined && (typeof binding.destination_address !== 'string' || !binding.destination_address))) throw Error('INVALID_SEND_EMAIL_BINDING');
    add({type:'send_email',name:binding.name,
      ...(binding.destination_address ? {destination_address:binding.destination_address}:{}),
      ...(binding.allowed_destination_addresses ? {allowed_destination_addresses:binding.allowed_destination_addresses}:{}),
      ...(binding.allowed_sender_addresses ? {allowed_sender_addresses:binding.allowed_sender_addresses}:{})});
  }
  if (config.hyperdrive?.length || config.kv_namespaces?.length) throw Error('UNREVIEWED_BINDING_TYPE');
  const crons=config.triggers?.crons || [];
  const expected=config.name==='videoq-api'?['17 3 * * *']:[];
  if(JSON.stringify(crons)!==JSON.stringify(expected))throw Error('CRON_DEFINITIONS_BELONG_TO_TERRAFORM_FOUNDATION');
  const lastMigration=config.migrations?.at(-1)?.tag;
  if (lastMigration && lastMigration !== migrationTag) throw Error('DURABLE_OBJECT_MIGRATION_TAG_REQUIRES_REVIEW');
  const result={compatibility_date:config.compatibility_date,compatibility_flags:config.compatibility_flags || [],bindings:[...bindings.values()]};
  if (config.main) {
    const directory=path.dirname(config.main);const modules=[];
    function walk(dir) {
      for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
        const filename=path.join(dir,entry.name);
        if (entry.isSymbolicLink()) throw Error('ARTIFACT_SYMLINK_REJECTED');
        if (entry.isDirectory()) {walk(filename);continue;}
        if ((!config.upload_source_maps && entry.name.endsWith('.map')) || entry.name === 'README.md') continue;
        const type=/\.(?:js|mjs)$/.test(entry.name)?'application/javascript+module':entry.name.endsWith('.wasm')?'application/wasm':entry.name.endsWith('.map')?'application/source-map':'text/plain';
        modules.push({name:path.relative(directory,filename).split(path.sep).join('/'),content_type:type,content_base64:fs.readFileSync(filename).toString('base64')});
      }
    }
    walk(directory);result.main_module=path.basename(config.main);result.modules=modules;
    // Static asset headers are also runtime modules, independent of hashed imports.
    for (const name of ['_headers','_redirects']) {
      const file=config.assets && path.join(config.assets.directory,name);
      if(file && fs.existsSync(file) && !modules.some(module=>module.name===name)) modules.push({name,content_type:'text/plain',content_base64:fs.readFileSync(file).toString('base64')});
    }
  }
  if (config.assets) {
    const {directory,binding,...assetConfig}=config.assets;
    result.assets={directory,config:assetConfig};
  }
  return result;
}
// Imported versions may have a null computed tag in Terraform state. Resolve it
// from the exact deployed version, while retaining state and config drift checks.
function releaseMigrationTag(stateVersion, deployedVersion) {
  if (!stateVersion?.id || deployedVersion?.id !== stateVersion.id) throw Error('DEPLOYED_VERSION_ID_MISMATCH');
  const tag = deployedVersion.resources?.script_runtime?.migration_tag;
  if (tag !== undefined && (typeof tag !== 'string' || !tag)) throw Error('INVALID_DEPLOYED_MIGRATION_TAG');
  if (stateVersion.migration_tag != null && stateVersion.migration_tag !== tag) throw Error('DURABLE_OBJECT_MIGRATION_TAG_DRIFT_REQUIRES_REVIEW');
  return tag;
}
async function main() {
  const [component,configPath]=process.argv.slice(2);const name=WORKERS[component];
  if (!name || !configPath) throw Error('EXPECTED_COMPONENT_AND_TRUSTED_CONFIG');
  const config=JSON.parse(fs.readFileSync(configPath,'utf8'));
  if (config.name !== name) throw Error('WRONG_PRODUCTION_WORKER');
  if (!process.env.CLOUDFLARE_API_TOKEN) throw Error('CLOUDFLARE_API_TOKEN_REQUIRED');
  const root=path.resolve(__dirname,'../..');const work=fs.mkdtempSync(path.join(os.tmpdir(),'videoq-release-'));
  const wrapper=path.join(root,'infra/bin/terraform-r2.cjs');const rootArg='-chdir='+path.join(root,'infra/cloudflare-releases',component);
  function tf(args,{json=false}={}) {
    const result=spawnSync(process.execPath,[wrapper,rootArg,...args],{encoding:'utf8',maxBuffer:512*1024*1024});
    fs.writeFileSync(path.join(work,`terraform-${args[0]}.log`),result.stdout+result.stderr,{mode:0o600});
    if(result.status!==0) {
      if(result.error)console.error('terraform '+args[0]+' spawn error: '+(result.error.code||result.error.name));
      for(const line of result.stdout.split('\n'))try{const e=JSON.parse(line);if(e.type==='diagnostic' && e.diagnostic.severity==='error')console.error(e.diagnostic.summary);}catch{}
      throw Error(`TERRAFORM_${args[0].toUpperCase()}_FAILED`);
    }
    return json?JSON.parse(result.stdout):result.stdout;
  }
  async function api(suffix) {
    const response=await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/workers/scripts/${name}/${suffix}`,{headers:{Authorization:'Bearer '+process.env.CLOUDFLARE_API_TOKEN},redirect:'error',signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw Error('CLOUDFLARE_DEPLOYMENT_READ_FAILED');const data=await response.json();if(!data.success)throw Error('CLOUDFLARE_API_ERROR');return data.result;
  }
  // A Worker created without code may have no script-level deployment list yet.
  async function liveDeployments() {
    const response=await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/workers/scripts/${name}/deployments`,{headers:{Authorization:'Bearer '+process.env.CLOUDFLARE_API_TOKEN},redirect:'error',signal:AbortSignal.timeout(30000)});
    if(response.status===404){await response.body?.cancel();return [];}
    if(!response.ok)throw Error('CLOUDFLARE_DEPLOYMENT_READ_FAILED');const data=await response.json();if(!data.success)throw Error('CLOUDFLARE_API_ERROR');return data.result.deployments;
  }
  try {
    tf(['init','-lockfile=readonly','-input=false']);
    const state=tf(['state','pull'],{json:true});
    const first=releaseResourceCount(state)===0 && isFirstRelease(component,state,await liveDeployments());
    const version=first?null:singleReleaseVersion(state);
    async function assertActive() {
      if(first) {
        if((await liveDeployments()).length!==0)throw Error('FIRST_RELEASE_REQUIRES_UNDEPLOYED_WORKER');
        return;
      }
      const live=await api('deployments');const active=live.deployments[0]?.versions;
      if(active?.length!==1 || active[0].version_id!==version.id || active[0].percentage!==100)throw Error('ACTIVE_VERSION_DRIFT_REQUIRES_RECONCILIATION');
    }
    await assertActive();
    const migrationTag=first?undefined:releaseMigrationTag(version,await api('versions/'+version.id));
    // Nothing is deployed yet, so there are no secrets or Durable Objects to inherit.
    const settings=first?{bindings:[]}:await api('settings');
    const release={version:releaseVersion(config,settings,version?.id,migrationTag,secretsStoreBindings(component))};
    assertNoSecretValues(release.version.bindings);
    if(/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA||''))release.version.annotations={workers_tag:process.env.GITHUB_SHA,workers_message:'VideoQ reviewed main '+process.env.GITHUB_SHA};
    const variables=path.join(work,'release.tfvars.json');fs.writeFileSync(variables,JSON.stringify({release}),{mode:0o600});
    const plan=path.join(work,'release.tfplan');
    tf(['plan','-json','-input=false','-var-file='+variables,'-out='+plan]);
    const proposed=tf(['show','-json',plan],{json:true});
    assertPlanHasNoSecretValues(proposed);
    // Repository-wide guard (#1974): any secret material in the next state blocks the apply.
    assertPlanFree(proposed,{root:'infra/cloudflare-releases/'+component});
    for(const resource of proposed.resource_changes || []) {
      if(!['module.release.cloudflare_worker_version.release','module.release.cloudflare_workers_deployment.active'].includes(resource.address))throw Error('UNEXPECTED_RELEASE_RESOURCE');
      if(first && resource.change.actions.join()!=='create')throw Error('FIRST_RELEASE_MAY_ONLY_CREATE');
      if(resource.change.actions.includes('delete') && !['cloudflare_worker_version','cloudflare_workers_deployment'].includes(resource.type))throw Error('UNEXPECTED_INFRASTRUCTURE_DELETION');
    }
    await assertActive();
    tf(['apply','-json','-input=false',plan]);
    if(component==='web' && process.env.GITHUB_OUTPUT) {
      const deployed=singleReleaseVersion(tf(['state','pull'],{json:true}));
      fs.appendFileSync(process.env.GITHUB_OUTPUT,`version_id=${deployed.id}\n`);
    }
    console.log(`Deployed ${name} through Terraform with R2 state.`);
  } finally {fs.rmSync(work,{recursive:true,force:true});}
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={releaseVersion,secretsStoreBindings,assertNoSecretValues,assertPlanHasNoSecretValues,releaseMigrationTag,singleReleaseVersion,isFirstRelease,releaseResourceCount,SECRETS_STORE,WORKERS};
