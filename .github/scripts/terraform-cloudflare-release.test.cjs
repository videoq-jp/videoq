const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {releaseVersion,releaseMigrationTag,singleReleaseVersion}=require('./terraform-cloudflare-release.cjs');
const settings={bindings:[{name:'AUTH_SECRET',type:'secret_text'},{name:'STATE',type:'durable_object_namespace',class_name:'State',namespace_id:'existing-namespace'}]};
const config={compatibility_date:'2026-11-23',vars:{ENVIRONMENT:'production'},durable_objects:{bindings:[{name:'STATE',class_name:'State'}]},migrations:[{tag:'v1',new_sqlite_classes:['State']}]};
test('release identity excludes deposed versions and rejects ambiguous or unsafe output values',()=>{
 const state={resources:[{type:'cloudflare_worker_version',instances:[{deposed:'old',attributes:{id:'old'}},{attributes:{id:'current-release'}}]}]};
 assert.equal(singleReleaseVersion(state).id,'current-release');
 assert.throws(()=>singleReleaseVersion({resources:[]}),/ONE_CURRENT_VERSION/);
 state.resources[0].instances.push({attributes:{id:'second'}});
 assert.throws(()=>singleReleaseVersion(state),/ONE_CURRENT_VERSION/);
 assert.throws(()=>singleReleaseVersion({resources:[{type:'cloudflare_worker_version',instances:[{attributes:{id:'unsafe\nvalue'}}]}]}),/ONE_CURRENT_VERSION/);
});
test('secrets inherit from the deployed version and Durable Objects retain their namespace',()=>{
 const value=releaseVersion(config,settings,'deployed-version','v1');
 assert.deepEqual(value.bindings.find(b=>b.name==='AUTH_SECRET'),{type:'inherit',name:'AUTH_SECRET',version_id:'deployed-version'});
 assert.equal(value.bindings.find(b=>b.name==='STATE').namespace_id,'existing-namespace');
 assert.equal(value.migrations,undefined);
});
test('unknown object migrations and accidental plaintext secrets are rejected',()=>{
 assert.throws(()=>releaseVersion(config,settings,'deployed-version','v2'),/MIGRATION_TAG/);
 assert.throws(()=>releaseVersion({...config,vars:{AUTH_SECRET:'unsafe'}},settings,'version','v1'),/PLAINTEXT/);
 assert.throws(()=>releaseVersion(config,{bindings:[]},'version','v1'),/DURABLE_OBJECT_MIGRATION/);
});
test('Service and release metadata bindings survive the Terraform artifact translation',()=>{
 const result=releaseVersion({services:[{binding:'API',service:'videoq-api'}],version_metadata:{binding:'VERSION'}},{bindings:[]},'version');
 assert.deepEqual(result.bindings,[{type:'service',name:'API',service:'videoq-api'},{type:'version_metadata',name:'VERSION'}]);
 assert.throws(()=>releaseVersion({services:[{binding:'API'}]},{bindings:[]},'version'),/INVALID_SERVICE_BINDING/);
 assert.throws(()=>releaseVersion({vars:{API:'conflict'},services:[{binding:'API',service:'videoq-api'}]},{bindings:[]},'version'),/DUPLICATE_BINDING/);
});
test('prebuilt JavaScript and static header modules are preserved without bundling',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cf-release-test-'));
 try {
  fs.mkdirSync(path.join(root,'worker'));fs.mkdirSync(path.join(root,'assets'));
  fs.writeFileSync(path.join(root,'worker','index.js'),'export default {}');
  fs.writeFileSync(path.join(root,'worker','index.js.map'),'not uploaded');
  fs.writeFileSync(path.join(root,'assets','_headers'),'/*\n  X-Test: yes');
  const value=releaseVersion({compatibility_date:'2026-11-23',main:path.join(root,'worker','index.js'),assets:{directory:path.join(root,'assets'),binding:'ASSETS',not_found_handling:'none'}},{bindings:[]},'version');
  assert.deepEqual(value.modules.map(m=>[m.name,m.content_type]),[['index.js','application/javascript+module'],['_headers','text/plain']]);
  assert.equal(value.assets.directory,path.join(root,'assets'));
  assert.deepEqual(value.assets.config,{not_found_handling:'none'});
  fs.symlinkSync(path.join(root,'assets','_headers'),path.join(root,'worker','link'));
  assert.throws(()=>releaseVersion({main:path.join(root,'worker','index.js')},{bindings:[]},'version'),/SYMLINK/);
 } finally {fs.rmSync(root,{recursive:true,force:true});}
});
test('cron observations reject malformed or duplicate schedules',()=>{
 const {crons}=require('../../infra/bin/read-worker-schedules.cjs');
 assert.deepEqual(crons({schedules:[{cron:'17 3 * * *'}]}),['17 3 * * *']);
 assert.throws(()=>crons({}),/INVALID_CRON/);
 assert.throws(()=>crons({schedules:[{cron:'17 3 * * *'},{cron:'17 3 * * *'}]}),/DUPLICATE_CRON/);
});
test('source maps are uploaded only when the trusted release configuration enables them',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cf-release-sourcemaps-'));
 try {
  fs.writeFileSync(path.join(root,'index.js'),'export default {}');
  const sourceMap=JSON.stringify({version:3,sources:['src/index.ts'],mappings:''});
  fs.writeFileSync(path.join(root,'index.js.map'),sourceMap);
  const config={main:path.join(root,'index.js'),upload_source_maps:true};
  const enabled=releaseVersion(config,{bindings:[]},'version');
  const map=enabled.modules.find(m=>m.name==='index.js.map');
  assert.equal(map.content_type,'application/source-map');
  assert.equal(Buffer.from(map.content_base64,'base64').toString(),sourceMap);
  const disabled=releaseVersion({...config,upload_source_maps:false},{bindings:[]},'version');
  assert.equal(disabled.modules.some(m=>m.name.endsWith('.map')),false);
 } finally {fs.rmSync(root,{recursive:true,force:true});}
});

test('an imported null state tag is resolved from the exact deployed version',()=>{
 const state={id:'deployed-version',migration_tag:null};
 const live={id:state.id,resources:{script_runtime:{migration_tag:'v1'}}};
 const tag=releaseMigrationTag(state,live);
 assert.equal(tag,'v1');
 const result=releaseVersion(config,settings,state.id,tag);
 assert.equal(result.bindings.find(binding=>binding.name==='STATE').namespace_id,'existing-namespace');
 assert.equal(result.migrations,undefined);
 assert.equal(releaseMigrationTag({...state,migration_tag:'v1'},live),'v1');
});
test('live tag drift and a different deployed version remain blocked',()=>{
 const state={id:'deployed-version',migration_tag:'v1'};
 assert.throws(()=>releaseMigrationTag(state,{id:'other-version'}),/VERSION_ID_MISMATCH/);
 assert.throws(()=>releaseMigrationTag(state,{id:state.id,resources:{script_runtime:{migration_tag:'v2'}}}),/MIGRATION_TAG_DRIFT/);
 assert.throws(()=>releaseMigrationTag(state,{id:state.id,resources:{script_runtime:{}}}),/MIGRATION_TAG_DRIFT/);
 assert.throws(()=>releaseMigrationTag({...state,migration_tag:null},{id:state.id,resources:{script_runtime:{migration_tag:123}}}),/INVALID_DEPLOYED_MIGRATION_TAG/);
});
test('missing or different live tags cannot authorize new object migrations',()=>{
 const state={id:'deployed-version',migration_tag:null};
 for (const runtime of [{},{migration_tag:'v2'}]) {
  const tag=releaseMigrationTag(state,{id:state.id,resources:{script_runtime:runtime}});
  assert.throws(()=>releaseVersion(config,settings,state.id,tag),/MIGRATION_TAG_REQUIRES_REVIEW/);
 }
 // Workers without Durable Objects need no migration tag.
 assert.equal(releaseMigrationTag(state,{id:state.id,resources:{script_runtime:{}}}),undefined);
});

test('no secret value can reach the release tfvars or an applied plan',()=>{
 const {assertNoSecretValues,assertPlanHasNoSecretValues}=require('./terraform-cloudflare-release.cjs');
 const safe=releaseVersion(config,settings,'deployed-version','v1');
 assert.doesNotThrow(()=>assertNoSecretValues(safe.bindings));
 for (const binding of [{type:'secret_text',name:'K',text:'synthetic'},{type:'secret_text',name:'K'},{type:'secret_key',name:'K',key_base64:'c3ludGhldGlj'},
  {type:'secret_key',name:'K',key_jwk:{k:'synthetic'}},{type:'inherit',name:'K',text:'synthetic'},{type:'secrets_store_secret',name:'K',store_id:'a'.repeat(32),secret_name:'K',text:'synthetic'}])
  assert.throws(()=>assertNoSecretValues([...safe.bindings,binding]),/SECRET_VALUE_MUST_NOT_REACH_TERRAFORM/);
 // The provider reads inherited secrets back as value-less secret_text; only values are refused.
 const plan=after=>({resource_changes:[{type:'cloudflare_worker_version',change:{before:{bindings:[{type:'secret_text',name:'K',text:'old'}]},after:{bindings:after}}}]});
 assert.doesNotThrow(()=>assertPlanHasNoSecretValues(plan([{type:'inherit',name:'K',text:null,version_id:'v'},{type:'plain_text',name:'P',text:'public'},{type:'secret_text',name:'S',text:null}])));
 assert.throws(()=>assertPlanHasNoSecretValues(plan([{type:'secret_text',name:'K',text:'synthetic'}])),/SECRET_VALUE/);
 assert.throws(()=>assertPlanHasNoSecretValues(plan([{type:'secret_key',name:'K',key_base64:'c3ludGhldGlj'}])),/SECRET_VALUE/);
});
test('the release script has no path that copies a secret from its environment',()=>{
 const source=fs.readFileSync(path.join(__dirname,'terraform-cloudflare-release.cjs'),'utf8');
 assert.doesNotMatch(source,/YOUTUBE_DATA_API_KEY\s*\]|env\[name\]|process\.env\.YOUTUBE/);
 assert.doesNotMatch(source,/type:'secret_text',name,text/);
});
test('Secrets Store references replace legacy secrets by name and carry no value',()=>{
 const {secretsStoreBindings,SECRETS_STORE}=require('./terraform-cloudflare-release.cjs');
 const store='0123456789abcdef0123456789abcdef';
 const catalog={api:{store_id:store,secrets:{YOUTUBE_DATA_API_KEY:'VIDEOQ_YOUTUBE_DATA_API_KEY'}}};
 const stored=secretsStoreBindings('api',catalog);
 assert.deepEqual(stored,[{type:'secrets_store_secret',name:'YOUTUBE_DATA_API_KEY',store_id:store,secret_name:'VIDEOQ_YOUTUBE_DATA_API_KEY'}]);
 assert.deepEqual(secretsStoreBindings('web',catalog),[]);
 // Before the store exists, the deployed Worker secret keeps being inherited.
 assert.equal(SECRETS_STORE.api.secrets.YOUTUBE_DATA_API_KEY,'VIDEOQ_YOUTUBE_DATA_API_KEY');
 assert.equal(SECRETS_STORE.api.secrets.YOUTUBE_OAUTH_CLIENT_ID,'VIDEOQ_YOUTUBE_OAUTH_CLIENT_ID');
 assert.equal(SECRETS_STORE.api.secrets.YOUTUBE_OAUTH_CLIENT_SECRET,'VIDEOQ_YOUTUBE_OAUTH_CLIENT_SECRET');
 assert.deepEqual(secretsStoreBindings('api',{api:{...catalog.api,store_id:''}}),[]);
 assert.throws(()=>secretsStoreBindings('api',{api:{...catalog.api,store_id:'REPLACE_ME'}}),/INVALID_SECRETS_STORE_ID/);
 assert.throws(()=>secretsStoreBindings('api',{api:{store_id:store,secrets:{K:'bad name'}}}),/SECRET_NAME/);
 const legacy={bindings:[...settings.bindings,{name:'YOUTUBE_DATA_API_KEY',type:'secret_text'}]};
 const inherited=releaseVersion(config,legacy,'deployed-version','v1');
 assert.deepEqual(inherited.bindings.find(b=>b.name==='YOUTUBE_DATA_API_KEY'),{type:'inherit',name:'YOUTUBE_DATA_API_KEY',version_id:'deployed-version'});
 for (const current of [legacy,{bindings:[...settings.bindings,{name:'YOUTUBE_DATA_API_KEY',type:'secrets_store_secret',store_id:store,secret_name:'VIDEOQ_YOUTUBE_DATA_API_KEY'}]},settings]) {
  const migrated=releaseVersion(config,current,'deployed-version','v1',stored);
  assert.deepEqual(migrated.bindings.filter(b=>b.name==='YOUTUBE_DATA_API_KEY'),stored);
  assert.deepEqual(migrated.bindings.find(b=>b.name==='AUTH_SECRET'),{type:'inherit',name:'AUTH_SECRET',version_id:'deployed-version'});
 }
 // An undeclared Secrets Store binding is inherited rather than silently dropped.
 const other=releaseVersion(config,{bindings:[...settings.bindings,{name:'OTHER',type:'secrets_store_secret',store_id:store,secret_name:'OTHER'}]},'deployed-version','v1');
 assert.deepEqual(other.bindings.find(b=>b.name==='OTHER'),{type:'inherit',name:'OTHER',version_id:'deployed-version'});
 assert.throws(()=>releaseVersion(config,{bindings:[...settings.bindings,{name:'YOUTUBE_DATA_API_KEY',type:'plain_text',text:'x'}]},'deployed-version','v1',stored),/NAME_CONFLICT/);
 assert.throws(()=>releaseVersion({...config,vars:{...config.vars,YOUTUBE_DATA_API_KEY:'x'}},settings,'deployed-version','v1',stored),/SECRET_BINDING_CANNOT_BECOME_PLAINTEXT/);
});
test('send_email bindings keep their sender restriction through the Terraform translation',()=>{
 const result=releaseVersion({send_email:[{name:'INVITATION_EMAIL',allowed_sender_addresses:['noreply@videoq.jp']}]},{bindings:[]},'version');
 assert.deepEqual(result.bindings,[{type:'send_email',name:'INVITATION_EMAIL',allowed_sender_addresses:['noreply@videoq.jp']}]);
 const full=releaseVersion({send_email:[{name:'ALERTS',destination_address:'ops@example.com',allowed_destination_addresses:['ops@example.com']}]},{bindings:[]},'version');
 assert.deepEqual(full.bindings,[{type:'send_email',name:'ALERTS',destination_address:'ops@example.com',allowed_destination_addresses:['ops@example.com']}]);
 for(const binding of [{},{name:''},{name:'E',allowed_sender_addresses:[]},{name:'E',allowed_sender_addresses:'noreply@videoq.jp'},
   {name:'E',allowed_destination_addresses:[1]},{name:'E',destination_address:''}])
  assert.throws(()=>releaseVersion({send_email:[binding]},{bindings:[]},'version'),/INVALID_SEND_EMAIL_BINDING/);
 assert.throws(()=>releaseVersion({vars:{INVITATION_EMAIL:'x'},send_email:[{name:'INVITATION_EMAIL'}]},{bindings:[]},'version'),/DUPLICATE_BINDING/);
});
test('only the support mail Worker may create its first version, and only while nothing is deployed',()=>{
 const {isFirstRelease,releaseResourceCount,WORKERS}=require('./terraform-cloudflare-release.cjs');
 const empty={resources:[]};
 const released={resources:[{type:'cloudflare_worker_version',instances:[{attributes:{id:'v1'}}]},{type:'cloudflare_workers_deployment',instances:[{attributes:{id:'d1'}}]}]};
 assert.equal(WORKERS['support-mail'],'videoq-support-mail');
 assert.equal(releaseResourceCount(empty),0);
 assert.equal(releaseResourceCount(released),2);
 assert.equal(isFirstRelease('support-mail',empty,[]),true);
 assert.equal(isFirstRelease('support-mail',released,[]),false);
 // Lost state for an existing Worker must never turn into a fresh release.
 for (const component of ['api','web','docs','maintenance'])assert.throws(()=>isFirstRelease(component,empty,[]),/MUST_HAVE_ONE_CURRENT_VERSION/);
 // A version deployed outside Terraform must be imported, not shadowed.
 assert.throws(()=>isFirstRelease('support-mail',empty,[{id:'out-of-band'}]),/REQUIRES_UNDEPLOYED_WORKER/);
 assert.throws(()=>isFirstRelease('support-mail',empty,undefined),/REQUIRES_UNDEPLOYED_WORKER/);
 // A deposed leftover alone still counts as empty.
 assert.equal(releaseResourceCount({resources:[{type:'cloudflare_worker_version',instances:[{deposed:'x',attributes:{id:'old'}}]}]}),0);
});
test('the first support mail version binds its secrets by reference and inherits nothing',()=>{
 const {secretsStoreBindings,assertNoSecretValues}=require('./terraform-cloudflare-release.cjs');
 const stored=secretsStoreBindings('support-mail');
 assert.deepEqual(stored.map(b=>[b.name,b.secret_name]),[['FORWARD_TO','VIDEOQ_SUPPORT_MAIL_FORWARD_TO'],['MAILGUN_API_KEY','VIDEOQ_SUPPORT_MAIL_MAILGUN_API_KEY']]);
 const version=releaseVersion({compatibility_date:'2026-12-01',vars:{SUPPORT_ADDRESS:'support@example.com'},ai:{binding:'AI'},
  workflows:[{binding:'TRIAGE_WORKFLOW',name:'videoq-support-mail-triage',class_name:'SupportTriageWorkflow'}]},{bindings:[]},undefined,undefined,stored);
 assert.equal(version.bindings.some(b=>b.type==='inherit'),false);
 assert.deepEqual(version.bindings.find(b=>b.name==='TRIAGE_WORKFLOW'),{type:'workflow',name:'TRIAGE_WORKFLOW',workflow_name:'videoq-support-mail-triage',class_name:'SupportTriageWorkflow'});
 assertNoSecretValues(version.bindings);
 assert.throws(()=>releaseVersion({compatibility_date:'2026-12-01',vars:{FORWARD_TO:'x@example.com'}},{bindings:[]},undefined,undefined,stored),/SECRET_BINDING_CANNOT_BECOME_PLAINTEXT/);
});
