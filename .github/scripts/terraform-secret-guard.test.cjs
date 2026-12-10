'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const guard = require('./terraform-secret-guard.cjs');
const script = path.join(__dirname, 'terraform-secret-guard.cjs');
// Every planted value contains PRIVATE so any leak into output is detectable.
const worker = (bindings, sensitive) => ({address: 'module.release.cloudflare_worker_version.release', mode: 'managed', type: 'cloudflare_worker_version', name: 'release',
  change: {actions: ['create'], before: null, after: {id: null, bindings}, after_sensitive: {bindings: sensitive ?? bindings.map(() => ({text: true}))}}});
const secretPlan = () => ({
  resource_changes: [
    worker([{type: 'plain_text', name: 'ENVIRONMENT', text: 'production'}, {type: 'secret_text', name: 'YOUTUBE_DATA_API_KEY', text: 'PRIVATE_KEY_VALUE'}]),
    {address: 'aws_iam_access_key.legacy', mode: 'managed', type: 'aws_iam_access_key', name: 'legacy',
      change: {actions: ['create'], after: {id: 'AKIAEXAMPLE', secret: 'PRIVATE_SECRET'}, after_sensitive: {secret: true}}},
    {address: 'aws_lambda_function.worker["PRIVATE@example.com"]', mode: 'managed', type: 'aws_lambda_function', name: 'worker',
      change: {actions: ['update'], after: {environment: [{variables: {R2_SECRET_ACCESS_KEY: 'PRIVATE_R2', LOG_LEVEL: 'info', 'PRIVATE@example.com': 'x'}}]}, after_sensitive: {}}},
    {address: 'data.aws_secretsmanager_secret_version.db', mode: 'data', type: 'aws_secretsmanager_secret_version', name: 'db',
      change: {actions: ['read'], after: {secret_string: 'PRIVATE_DB'}, after_sensitive: {secret_string: true}}},
  ],
  variables: {db_password: {value: 'PRIVATE_VARIABLE'}, email_addresses: {value: ['PRIVATE@example.com']}},
  output_changes: {admin_token: {actions: ['create'], after: 'PRIVATE_OUTPUT', after_sensitive: true}},
});
const cleanPlan = () => ({
  resource_changes: [
    worker([{type: 'plain_text', name: 'ENVIRONMENT', text: 'production'}, {type: 'inherit', name: 'AUTH_SECRET', version_id: 'v1'},
      {type: 'secrets_store_secret', name: 'YOUTUBE_DATA_API_KEY', store_id: 'a'.repeat(32), secret_name: 'VIDEOQ_YOUTUBE_DATA_API_KEY'}]),
    {address: 'aws_ssm_parameter.app', mode: 'managed', type: 'aws_ssm_parameter', name: 'app',
      change: {actions: ['create'], after: {name: '/videoq/prod/app', type: 'SecureString', value: null, value_wo: null, value_wo_version: 0, has_value_wo: true}, after_sensitive: {value: true, value_wo: true}}},
    {address: 'aws_iam_access_key.retired', mode: 'managed', type: 'aws_iam_access_key', name: 'retired', change: {actions: ['delete'], before: {secret: 'PRIVATE_BEFORE'}, after: null}},
  ],
  variables: {email_addresses: {value: ['PRIVATE@example.com']}, api_token_id: {value: 'id'}},
  prior_state: {values: {root_module: {child_modules: [{resources: [{address: 'module.release.cloudflare_worker_version.release', type: 'cloudflare_worker_version',
    values: {bindings: [{type: 'secret_text', name: 'YOUTUBE_DATA_API_KEY', text: 'PRIVATE_OLD_KEY'}]}, sensitive_values: {bindings: [{text: true}]}}]}]}}},
});
const silent = {log: () => {}};

test('a plan that would store secret material fails with value-free findings', () => {
  const lines = [];
  assert.throws(() => guard.assertPlanFree(secretPlan(), {root: 'infra/cloudflare-releases/api', allowlist: [], log: line => lines.push(line)}), /TERRAFORM_PLAN_CONTAINS_SECRET_MATERIAL/);
  const blocked = lines.filter(line => line.startsWith('BLOCKED')).sort();
  assert.deepEqual(blocked, [
    'BLOCKED secret-attribute aws_iam_access_key.legacy secret',
    'BLOCKED secret-attribute data.aws_secretsmanager_secret_version.db secret_string',
    'BLOCKED secret-binding-value module.release.cloudflare_worker_version.release bindings[1].text',
    'BLOCKED secret-named-attribute aws_lambda_function.worker["<key>"] environment[0].variables.R2_SECRET_ACCESS_KEY',
    'BLOCKED secret-output output.admin_token (value)',
    'BLOCKED secret-variable var.db_password (value)',
  ]);
  assert.doesNotMatch(lines.join('\n'), /PRIVATE|example\.com/);
});

test('a plan without secret material passes; prior state is reported but does not block removal', () => {
  const lines = [];
  const result = guard.assertPlanFree(cleanPlan(), {root: 'infra/cloudflare-releases/api', allowlist: [], log: line => lines.push(line)});
  assert.equal(result.blocked.length, 0);
  assert.deepEqual(result.existing, [{rule: 'secret-binding-value', address: 'module.release.cloudflare_worker_version.release', path: 'bindings[0].text'}]);
  // plain_text bindings are Sensitive in the provider schema but are configuration, not secrets.
  assert.deepEqual(result.notices.map(item => item.path), ['bindings[0].text']);
  assert.doesNotMatch(lines.join('\n'), /PRIVATE|example\.com/);
});

test('reviewed allowlist entries permit only the exact root, rule, address and path', () => {
  const entry = {root: 'infra/identity', rule: 'secret-attribute', address: 'aws_iam_access_key.legacy', path: 'secret',
    reason: 'Retained until the legacy consumer is retired', protection: 'State bucket token scoped to CI; key limited to one queue', issue: '#1973', reviewed: '2026-12-10'};
  const plan = {resource_changes: [secretPlan().resource_changes[1]]};
  const result = guard.assertPlanFree(plan, {root: 'infra/identity', allowlist: [entry], ...silent});
  assert.equal(result.allowed.length, 1);
  assert.throws(() => guard.assertPlanFree(plan, {root: 'infra/cloudflare', allowlist: [entry], ...silent}), /SECRET_MATERIAL/);
  assert.throws(() => guard.assertPlanFree(plan, {root: 'infra/identity', allowlist: [{...entry, path: 'ses_smtp_password_v4'}], ...silent}), /SECRET_MATERIAL/);
  const wildcard = {resource_changes: [worker([{type: 'secret_text', name: 'A', text: 'PRIVATE'}])]};
  const wildEntry = {...entry, root: 'infra/cloudflare-releases/api', rule: 'secret-binding-value', address: 'module.release.cloudflare_worker_version.release', path: 'bindings[*].text'};
  assert.equal(guard.assertPlanFree(wildcard, {root: 'infra/cloudflare-releases/api', allowlist: [wildEntry], ...silent}).allowed.length, 1);
  // Unused entries are surfaced so stale exceptions get removed.
  const lines = [];
  guard.assertPlanFree(cleanPlan(), {root: 'infra/identity', allowlist: [entry], log: line => lines.push(line)});
  assert.ok(lines.some(line => line.startsWith('UNUSED-ALLOWLIST secret-attribute aws_iam_access_key.legacy secret (#1973)')));
});

test('allowlist entries without a reason, protection, issue or review date are rejected', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-allowlist-'));
  try {
    const file = path.join(directory, 'allowlist.json');
    const entry = {root: 'infra', rule: 'secret-attribute', address: 'a.b', path: 'secret', reason: 'Long enough reason for this', protection: 'Long enough protection text', issue: '#1', reviewed: '2026-12-10'};
    fs.writeFileSync(file, JSON.stringify({entries: [entry]}));
    assert.equal(guard.loadAllowlist(file).length, 1);
    for (const broken of [{reason: 'short'}, {protection: ''}, {issue: '1973'}, {reviewed: 'today'}, {rule: 'anything'}, {root: '../outside'}]) {
      fs.writeFileSync(file, JSON.stringify({entries: [{...entry, ...broken}]}));
      assert.throws(() => guard.loadAllowlist(file), /INVALID_SECRET_ALLOWLIST_ENTRY/);
    }
    fs.writeFileSync(file, '{"entries": PRIVATE');
    assert.throws(() => guard.loadAllowlist(file), /^Error: INVALID_SECRET_ALLOWLIST$/);
  } finally { fs.rmSync(directory, {recursive: true, force: true}); }
  // The checked-in allowlist is valid.
  assert.ok(Array.isArray(guard.loadAllowlist()));
});

test('state inventory lists secret-bearing attributes without values or unsafe keys', () => {
  const state = {version: 4, resources: [
    {mode: 'managed', type: 'cloudflare_worker_version', name: 'release', module: 'module.release', instances: [
      {attributes: {id: 'v', bindings: [{type: 'secret_text', name: 'K', text: 'PRIVATE_KEY'}, {type: 'plain_text', name: 'E', text: 'prod'}]},
        sensitive_attributes: [[{type: 'get_attr', value: 'bindings'}, {type: 'index', value: {value: 1, type: 'number'}}, {type: 'get_attr', value: 'text'}]]},
      {deposed: 'abc', attributes: {bindings: [{type: 'secret_text', name: 'K', text: null}]}}]},
    {mode: 'managed', type: 'cloudflare_email_routing_rule', name: 'alias', instances: [{index_key: 'PRIVATE@example.com', attributes: {matchers: [{value: 'PRIVATE@example.com'}]},
      sensitive_attributes: [[{type: 'get_attr', value: 'matchers'}]]}]},
    {mode: 'managed', type: 'aws_ssm_parameter', name: 'db', instances: [{attributes: {value: null, value_wo: null}}]},
  ], outputs: {token: {value: 'PRIVATE_OUT', sensitive: true}}};
  const result = guard.inspectState(state);
  assert.deepEqual(result.findings, [
    {rule: 'secret-binding-value', address: 'module.release.cloudflare_worker_version.release', path: 'bindings[0].text'},
    {rule: 'secret-output', address: 'output.token', path: '(value)'},
  ]);
  assert.deepEqual(result.notices.map(item => `${item.address} ${item.path}`), [
    'module.release.cloudflare_worker_version.release bindings[1].text', 'cloudflare_email_routing_rule.alias["<key>"] matchers[0].value']);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|example\.com/);
});

test('the CLI exits non-zero for secret plans and never echoes input values, even for invalid JSON', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-guard-cli-'));
  try {
    const run = (mode, content) => {
      const file = path.join(directory, 'input.json');
      fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
      return spawnSync(process.execPath, [script, mode, '--root', 'infra/cloudflare-releases/api', file], {encoding: 'utf8'});
    };
    const blocked = run('plan', secretPlan());
    assert.equal(blocked.status, 1);
    assert.match(blocked.stdout, /BLOCKED secret-binding-value/);
    const clean = run('plan', cleanPlan());
    assert.equal(clean.status, 0, clean.stderr);
    const stdin = spawnSync(process.execPath, [script, 'plan', '--root', 'infra', '-'], {input: JSON.stringify(secretPlan()), encoding: 'utf8'});
    assert.equal(stdin.status, 1);
    const invalid = run('plan', '{"secret": "PRIVATE_TRUNCATED');
    assert.equal(invalid.status, 2);
    assert.equal(invalid.stderr.trim(), 'INVALID_JSON_INPUT');
    const state = run('state', {resources: [{mode: 'managed', type: 'aws_iam_access_key', name: 'k', instances: [{attributes: {secret: 'PRIVATE'}}]}]});
    assert.equal(state.status, 1);
    for (const result of [blocked, clean, stdin, invalid, state]) assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE|example\.com/);
  } finally { fs.rmSync(directory, {recursive: true, force: true}); }
});

test('secret-name matching ignores identifiers, references and write-only arguments', () => {
  for (const name of ['secret_name', 'token_id', 'api_token_id', 'value_wo_version', 'secrets_store_id', 'R2_ACCESS_KEY_ID', 'key_id'])
    assert.doesNotMatch(name, guard.SECRET_NAME, name);
  for (const name of ['password', 'client_secret', 'R2_SECRET_ACCESS_KEY', 'USER_SECRET_ENCRYPTION_KEY', 'api_token', 'private_key_pem', 'DATABASE_URL'])
    assert.match(name, guard.SECRET_NAME, name);
  const result = guard.inspectValue('aws_db_instance', {password: null, password_wo: 'PRIVATE', password_wo_version: 1}, () => false);
  assert.deepEqual(result.findings, []);
});

test('every path that applies a Terraform plan runs the guard on that plan first', () => {
  const root = path.join(__dirname, '..', '..');
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');
  const before = (file, guardCall, applyCall) => {
    const source = read(file);
    assert.ok(source.includes(guardCall), `${file} must call ${guardCall}`);
    assert.ok(source.indexOf(guardCall) < source.indexOf(applyCall), `${file} must guard before ${applyCall}`);
  };
  before('.github/scripts/terraform-cloudflare-release.cjs', "assertPlanFree(proposed", "tf(['apply'");
  before('.github/scripts/terraform-cloudflare-foundation.cjs', 'assertPlanFree(data', "tf(['apply'");
  before('.github/scripts/reconcile-api-release.cjs', 'inspectState(adopted)', "tf(remote,['state','push'");
  before('infra/scripts/terraform_preflight.py', 'if not secret_guard(inspected.stdout)', '["terraform", "apply"');
  assert.match(read('.github/scripts/terraform-drift.py'), /guard_block_details\(output\)/);
  // Workflows never run plan/apply/show directly; they use the guarded scripts above.
  for (const directory of ['.github/workflows', '.github/actions']) {
    for (const file of fs.readdirSync(path.join(root, directory), {recursive: true}).filter(name => /\.ya?ml$/.test(name))) {
      assert.doesNotMatch(read(path.join(directory, file)), /\bterraform(?: -chdir=\S+)? (?:apply|plan|show)\b/, file);
    }
  }
});

test('dynamic-value type descriptors are not mistaken for secret values', () => {
  // Shape observed in a Terraform 1.15.1 state for terraform_data with a synthetic value.
  const result = guard.inspectValue('terraform_data', {input: {value: {password: 'PRIVATE', region: 'auto'}, type: ['object', {password: 'string', region: 'string'}]}}, () => false);
  assert.deepEqual(result.findings.map(item => item.steps.join('.')), ['input.value.password']);
});

test('data sources read during plan (only in prior_state) block; removed ones do not', () => {
  // Terraform 1.15 puts data sources read at plan time only in prior_state; they are written to the next state.
  const plan = {resource_changes: [], prior_state: {values: {root_module: {resources: [
    {address: 'data.terraform_remote_state.src', mode: 'data', type: 'terraform_remote_state', name: 'src',
      values: {backend: 'local', outputs: {db_password: 'PRIVATE_REMOTE'}}, sensitive_values: {outputs: {db_password: true}}},
    {address: 'data.aws_ssm_parameter.app', mode: 'data', type: 'aws_ssm_parameter', name: 'app',
      values: {name: '/videoq/app', value: 'PRIVATE_SSM', with_decryption: true}, sensitive_values: {value: true}},
    {address: 'aws_iam_access_key.old', mode: 'managed', type: 'aws_iam_access_key', name: 'old', values: {secret: 'PRIVATE_OLD'}},
  ]}}}};
  const lines = [];
  assert.throws(() => guard.assertPlanFree(plan, {root: 'infra', allowlist: [], log: line => lines.push(line)}), /SECRET_MATERIAL/);
  assert.deepEqual(lines.filter(line => line.startsWith('BLOCKED')).sort(), [
    'BLOCKED secret-attribute data.aws_ssm_parameter.app value',
    'BLOCKED secret-named-attribute data.terraform_remote_state.src outputs.db_password',
  ]);
  assert.ok(lines.includes('EXISTING secret-attribute aws_iam_access_key.old secret (already in state; see #1973)'));
  assert.doesNotMatch(lines.join('\n'), /PRIVATE/);
  // A deferred read can appear in both places; it is reported once.
  const both = {...plan, resource_changes: [{address: 'data.aws_ssm_parameter.app', mode: 'data', type: 'aws_ssm_parameter', name: 'app',
    change: {actions: ['read'], after: {value: 'PRIVATE_SSM'}, after_sensitive: {value: true}}}]};
  assert.equal(guard.inspectPlan(both).findings.filter(item => item.address === 'data.aws_ssm_parameter.app').length, 1);
});

test('root variable values are inspected, not only their names', () => {
  const plan = {variables: {
    release: {value: {version: {bindings: [{type: 'plain_text', name: 'E', text: 'prod'}, {type: 'secret_text', name: 'K', text: 'PRIVATE_VAR'}]}}},
    settings: {value: {password: {primary: 'PRIVATE_NESTED'}, tokens: [], api_token_id: 'id'}},
    config: {value: {api_key: ['PRIVATE_LIST']}},
    clean: {value: {name: 'x', secret_name: 'VIDEOQ_YOUTUBE_DATA_API_KEY', password: {}, store_id: 'a'.repeat(32)}},
  }};
  const findings = guard.inspectPlan(plan).findings.map(item => `${item.rule} ${item.address} ${item.path}`).sort();
  assert.deepEqual(findings, [
    'secret-binding-value var.release (value).version.bindings[1].text',
    'secret-named-attribute var.config (value).api_key',
    'secret-named-attribute var.settings (value).password',
  ]);
  assert.doesNotMatch(JSON.stringify(guard.inspectPlan(plan)), /PRIVATE/);
});
