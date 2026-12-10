'use strict';
// Terraform must not hold secret material (#1971, #1974). `sensitive = true`
// only redacts CLI output: plans and state still contain the value. This guard
// inspects `terraform show -json <plan>` (what the next state will contain) and
// raw state JSON (`terraform state pull`), and reports only addresses, attribute
// paths and rule names. It never prints, returns or logs a value.
// Policy: docs/operations/terraform-secrets.md
const fs = require('node:fs');
const path = require('node:path');

const ALLOWLIST = path.join(__dirname, '..', 'terraform-secret-allowlist.json');
const RULES = ['secret-binding-value', 'secret-attribute', 'secret-named-attribute', 'secret-variable', 'secret-output'];
// Worker binding types whose value fields hold secret material.
const SECRET_BINDING_TYPES = new Set(['secret_text', 'secret_key']);
const BINDING_VALUE_FIELDS = ['text', 'key_base64', 'key_jwk'];
// Provider attributes that hold the secret itself (not write-only). Checked
// whether or not the provider marks them sensitive.
const SECRET_ATTRIBUTES = {
  aws_iam_access_key: ['secret', 'ses_smtp_password_v4'],
  aws_ssm_parameter: ['value'],
  aws_secretsmanager_secret_version: ['secret_string', 'secret_binary'],
  aws_db_instance: ['password'],
  aws_rds_cluster: ['master_password'],
  cloudflare_api_token: ['value'],
  cloudflare_account_token: ['value'],
  cloudflare_secrets_store_secret: ['value'],
  cloudflare_workers_secret: ['secret_text'],
  random_password: ['result', 'bcrypt_hash'],
  tls_private_key: ['private_key_pem', 'private_key_openssh', 'private_key_pem_pkcs8'],
};
// Attribute, map-key, variable and output names that conventionally hold a
// secret. Anchored at the end so `secret_name`, `token_id`, `*_wo_version` do not match.
const SECRET_NAME = /(?:^|_)(?:password|passwd|passphrase|secret|secret_key|secret_access_key|access_token|refresh_token|auth_token|api_token|api_key|token|private_key|private_key_pem|private_key_openssh|key_base64|key_jwk|signing_key|encryption_key|connection_string|database_url|credential|credentials)$/i;
const SAFE_SEGMENT = /^[A-Za-z0-9_-]{1,100}$/;

const present = value => value !== null && value !== undefined && value !== '' &&
  !(Array.isArray(value) && value.length === 0) &&
  !(typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0);
// Map keys can be user data (for example e-mail addresses); print only identifier-like keys.
const segment = key => typeof key === 'number' ? `[${key}]` : SAFE_SEGMENT.test(key) ? `.${key}` : '.<key>';
const format = steps => steps.map(segment).join('').replace(/^\./, '') || '(root)';
function safeAddress(address) {
  if (typeof address !== 'string') return '<address>';
  return address.replace(/\["([^"\]]*)"\]/g, (_, key) => SAFE_SEGMENT.test(key) ? `["${key}"]` : '["<key>"]')
    .replace(/[^A-Za-z0-9_.\-[\]"<>*]/g, '?').slice(0, 300);
}
// after_sensitive / sensitive_values mirror the value; `true` marks a subtree.
function sensitiveIn(map, steps) {
  let node = map;
  for (const step of steps) {
    if (node === true) return true;
    if (!node || typeof node !== 'object') return false;
    node = node[step];
  }
  return node === true;
}

const hasScalar = node => Array.isArray(node) ? node.some(hasScalar) :
  node && typeof node === 'object' ? Object.values(node).some(hasScalar) :
  (typeof node === 'string' || typeof node === 'number') && present(node);

// Walk one resource value and return value-free findings and notices.
function inspectValue(type, value, sensitive) {
  const findings = [], notices = [];
  const typed = new Set(SECRET_ATTRIBUTES[type] || []);
  function walk(node, steps) {
    if (Array.isArray(node)) { node.forEach((item, index) => walk(item, [...steps, index])); return; }
    if (node && typeof node === 'object') {
      if (typeof node.type === 'string' && SECRET_BINDING_TYPES.has(node.type)) {
        for (const field of BINDING_VALUE_FIELDS) if (present(node[field])) findings.push({rule: 'secret-binding-value', steps: [...steps, field]});
      }
      // Dynamic attributes (for example terraform_data) are stored as {value, type};
      // `type` is a type descriptor such as ["object", {"password": "string"}], not data.
      const keys = Object.keys(node);
      const dynamic = keys.length === 2 && keys.includes('value') && Array.isArray(node.type);
      for (const [key, child] of Object.entries(node)) {
        if (dynamic && key === 'type') continue;
        const next = [...steps, key];
        if (steps.length === 0 && typed.has(key) && present(child)) { findings.push({rule: 'secret-attribute', steps: next}); continue; }
        // A secret-named key holding a scalar, or a list/object with any scalar
        // inside (for example a list of tokens or a credentials object), is a finding.
        if (!/_wo$/.test(key) && SECRET_NAME.test(key) && hasScalar(child)) {
          findings.push({rule: 'secret-named-attribute', steps: next}); continue;
        }
        walk(child, next);
      }
      return;
    }
    if (present(node) && typeof node !== 'boolean' && sensitive(steps)) notices.push({rule: 'sensitive-value', steps});
  }
  walk(value, []);
  // A binding value also matches no other rule; keep one finding per path.
  const seen = new Set();
  return {findings: findings.filter(item => { const key = format(item.steps); if (seen.has(key)) return false; seen.add(key); return true; }),
    notices: notices.filter(item => !findings.some(found => format(found.steps) === format(item.steps)))};
}

// Plan JSON: what the next state and the saved plan will contain (`after`,
// data reads, root variable values, outputs). Managed resources in prior_state
// are reported separately and never block, so a change that removes an existing
// secret can still be applied. Data sources read during plan appear only in
// prior_state (not in resource_changes) and are written to the next state again,
// so they block like any other new value.
function inspectPlan(plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw Error('INVALID_PLAN_JSON');
  const findings = [], notices = [], existing = [];
  const add = (list, item) => { if (!list.some(other => other.rule === item.rule && other.address === item.address && other.path === item.path)) list.push(item); };
  for (const change of plan.resource_changes || []) {
    const after = change?.change?.after;
    if (!present(after)) continue;
    const result = inspectValue(change.type, after, steps => sensitiveIn(change.change.after_sensitive, steps));
    const address = safeAddress(change.address);
    findings.push(...result.findings.map(item => ({rule: item.rule, address, path: format(item.steps)})));
    notices.push(...result.notices.map(item => ({rule: item.rule, address, path: format(item.steps)})));
  }
  // Root variable values are stored verbatim in the saved plan (-var-file,
  // TF_VAR_*), even when nothing references them. Ephemeral variables are not.
  for (const [name, variable] of Object.entries(plan.variables || {})) {
    const address = 'var.' + (SAFE_SEGMENT.test(name) ? name : '<name>');
    if (!present(variable?.value)) continue;
    if (SECRET_NAME.test(name)) { findings.push({rule: 'secret-variable', address, path: '(value)'}); continue; }
    const result = inspectValue(null, variable.value, () => false);
    findings.push(...result.findings.map(item => ({rule: item.rule, address, path: '(value)' + item.steps.map(segment).join('')})));
  }
  for (const [name, output] of Object.entries(plan.output_changes || {})) {
    if (!present(output?.after)) continue;
    const item = {address: 'output.' + (SAFE_SEGMENT.test(name) ? name : '<name>'), path: '(value)'};
    if (SECRET_NAME.test(name)) findings.push({rule: 'secret-output', ...item});
    else if (output.after_sensitive === true) notices.push({rule: 'sensitive-value', ...item});
  }
  for (const resource of moduleResources(plan.prior_state?.values?.root_module)) {
    const result = inspectValue(resource.type, resource.values, steps => sensitiveIn(resource.sensitive_values, steps));
    const address = safeAddress(resource.address);
    const data = resource.mode === 'data';
    for (const item of result.findings) add(data ? findings : existing, {rule: item.rule, address, path: format(item.steps)});
    if (data) for (const item of result.notices) add(notices, {rule: item.rule, address, path: format(item.steps)});
  }
  return {findings, notices, existing};
}
function moduleResources(module) {
  if (!module) return [];
  return [...(module.resources || []), ...(module.child_modules || []).flatMap(moduleResources)];
}

// Raw state (format version 4) from `terraform state pull` or a .tfstate/.backup file.
function stepsOf(pathSteps) {
  if (!Array.isArray(pathSteps)) return null;
  const steps = [];
  for (const step of pathSteps) {
    if (step?.type === 'get_attr' && typeof step.value === 'string') steps.push(step.value);
    else if (step?.type === 'index' && step.value && ['string', 'number'].includes(step.value.type)) steps.push(step.value.value);
    else return null;
  }
  return steps;
}
function inspectState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state) || !Array.isArray(state.resources ?? [])) throw Error('INVALID_STATE_JSON');
  const findings = [], notices = [];
  let instances = 0;
  for (const resource of state.resources || []) {
    const base = [resource.module, resource.mode === 'data' ? 'data' : null, resource.type, resource.name].filter(Boolean).join('.');
    for (const instance of resource.instances || []) {
      instances += 1;
      const key = instance.index_key === undefined ? '' : typeof instance.index_key === 'number' ? `[${instance.index_key}]` : `["${instance.index_key}"]`;
      const address = safeAddress(base + key) + (instance.deposed ? ' (deposed)' : '');
      const marked = (instance.sensitive_attributes || []).map(stepsOf).filter(Boolean);
      const sensitive = steps => marked.some(prefix => prefix.length <= steps.length && prefix.every((step, index) => String(step) === String(steps[index])));
      const result = inspectValue(resource.type, instance.attributes || {}, sensitive);
      findings.push(...result.findings.map(item => ({rule: item.rule, address, path: format(item.steps)})));
      notices.push(...result.notices.map(item => ({rule: item.rule, address, path: format(item.steps)})));
    }
  }
  for (const [name, output] of Object.entries(state.outputs || {})) {
    if (!present(output?.value)) continue;
    const item = {address: 'output.' + (SAFE_SEGMENT.test(name) ? name : '<name>'), path: '(value)'};
    if (SECRET_NAME.test(name)) findings.push({rule: 'secret-output', ...item});
    else if (output.sensitive) notices.push({rule: 'sensitive-value', ...item});
  }
  return {findings, notices, instances, resources: (state.resources || []).length};
}

// Reviewed exceptions: every entry names the root, rule, address and path it
// covers, and records why the value must stay in state and how it is protected.
function loadAllowlist(file = ALLOWLIST) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw Error('INVALID_SECRET_ALLOWLIST'); }
  if (!data || !Array.isArray(data.entries)) throw Error('INVALID_SECRET_ALLOWLIST');
  for (const entry of data.entries) {
    const valid = entry && typeof entry.root === 'string' && /^infra(?:\/[A-Za-z0-9_.-]+)*$/.test(entry.root) &&
      RULES.includes(entry.rule) && typeof entry.address === 'string' && entry.address.length > 0 &&
      typeof entry.path === 'string' && entry.path.length > 0 &&
      typeof entry.reason === 'string' && entry.reason.trim().length >= 20 &&
      typeof entry.protection === 'string' && entry.protection.trim().length >= 20 &&
      typeof entry.issue === 'string' && /^#\d+$/.test(entry.issue) &&
      typeof entry.reviewed === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.reviewed);
    if (!valid) throw Error('INVALID_SECRET_ALLOWLIST_ENTRY');
  }
  return data.entries;
}
const glob = pattern => new RegExp('^' + pattern.split('*').map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^.]*') + '$');
function applyAllowlist(findings, root, entries) {
  const used = new Set();
  const blocked = [], allowed = [];
  for (const finding of findings) {
    const match = entries.findIndex(entry => entry.root === root && entry.rule === finding.rule &&
      glob(entry.address).test(finding.address) && glob(entry.path).test(finding.path));
    if (match === -1) blocked.push(finding);
    else { used.add(match); allowed.push({...finding, issue: entries[match].issue}); }
  }
  const unused = entries.map((entry, index) => ({entry, index})).filter(({entry, index}) => entry.root === root && !used.has(index))
    .map(({entry}) => ({rule: entry.rule, address: entry.address, path: entry.path, issue: entry.issue}));
  return {blocked, allowed, unused};
}

// Throws with a fixed code when a plan would store secret material; `log`
// receives value-free lines only.
function assertPlanFree(plan, {root, allowlist = loadAllowlist(), log = line => console.error(line)} = {}) {
  if (!root) throw Error('TERRAFORM_ROOT_REQUIRED');
  const result = inspectPlan(plan);
  const verdict = applyAllowlist(result.findings, root, allowlist);
  for (const line of describe(root, result, verdict)) log(line);
  if (verdict.blocked.length) throw Error('TERRAFORM_PLAN_CONTAINS_SECRET_MATERIAL');
  return {...result, ...verdict};
}
function describe(root, result, verdict) {
  const lines = [`terraform-secret-guard ${root}: ${verdict.blocked.length} blocked, ${verdict.allowed.length} allowlisted, ` +
    `${result.notices.length} other sensitive value(s), ${result.existing?.length ?? 0} in prior state.`];
  for (const item of verdict.blocked) lines.push(`BLOCKED ${item.rule} ${item.address} ${item.path}`);
  for (const item of verdict.allowed) lines.push(`ALLOWLISTED ${item.rule} ${item.address} ${item.path} (${item.issue})`);
  for (const item of result.existing || []) lines.push(`EXISTING ${item.rule} ${item.address} ${item.path} (already in state; see #1973)`);
  for (const item of verdict.unused) lines.push(`UNUSED-ALLOWLIST ${item.rule} ${item.address} ${item.path} (${item.issue})`);
  if (verdict.blocked.length) lines.push('Keep the value outside Terraform or use an ephemeral value with a write-only argument. See docs/operations/terraform-secrets.md.');
  return lines;
}

function readInput(file) {
  const text = file === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(file, 'utf8');
  // JSON.parse errors quote the input, so they are replaced by a fixed code.
  try { return JSON.parse(text); } catch { throw Error('INVALID_JSON_INPUT'); }
}
function main(argv = process.argv.slice(2), {stdout = line => console.log(line), stderr = line => console.error(line)} = {}) {
  const [mode, ...rest] = argv;
  const option = name => { const index = rest.indexOf(name); return index === -1 ? undefined : rest[index + 1]; };
  const root = option('--root');
  const file = rest.at(-1);
  try {
    if (!['plan', 'state'].includes(mode) || !root || !file || file === root) throw Error('USAGE: terraform-secret-guard.cjs plan|state --root infra/<root> <file|->');
    const input = readInput(file);
    if (mode === 'plan') { assertPlanFree(input, {root, log: stdout}); return 0; }
    const result = inspectState(input);
    const verdict = applyAllowlist(result.findings, root, loadAllowlist());
    for (const line of describe(root, result, verdict)) stdout(line);
    return verdict.blocked.length ? 1 : 0;
  } catch (error) {
    stderr(/^[A-Z_]+$|^USAGE:/.test(error.message) ? error.message : 'TERRAFORM_SECRET_GUARD_FAILED');
    return error.message === 'TERRAFORM_PLAN_CONTAINS_SECRET_MATERIAL' ? 1 : 2;
  }
}
if (require.main === module) process.exitCode = main();
module.exports = {inspectPlan, inspectState, inspectValue, loadAllowlist, applyAllowlist, assertPlanFree, describe, safeAddress, main, RULES, SECRET_NAME, ALLOWLIST};
