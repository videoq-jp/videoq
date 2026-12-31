'use strict';
// Read-only, value-free inventory of the Terraform state bucket (#1973).
// Lists every object in the R2 state bucket, parses each current state and
// (optionally) each immutable pre-apply snapshot under history/, and reports
// per state key which secret-bearing attributes are present: rule, address and
// attribute path only. It issues GET requests only and never prints a value.
// Policy and follow-up steps: docs/operations/terraform-secrets.md
const crypto = require('node:crypto');
const fs = require('node:fs');
const {BUCKET, HOST} = require('../../infra/bin/terraform-r2.cjs');
const {inspectState, applyAllowlist, loadAllowlist} = require('./terraform-secret-guard.cjs');

// Backend keys from infra/TERRAFORM.md. Unknown *.tfstate keys are still inspected.
const STATE_ROOTS = {
  'videoq/prod/terraform.tfstate': 'infra',
  'videoq/bootstrap/terraform.tfstate': 'infra/bootstrap',
  'videoq/bootstrap/r2.tfstate': 'infra/r2-state',
  'videoq/prod/db-maintenance.tfstate': 'infra/db-maintenance/terraform',
  'videoq/prod/cloudflare.tfstate': 'infra/cloudflare',
  'videoq/prod/workers/api.tfstate': 'infra/cloudflare-releases/api',
  'videoq/prod/workers/web.tfstate': 'infra/cloudflare-releases/web',
  'videoq/prod/workers/docs.tfstate': 'infra/cloudflare-releases/docs',
  'videoq/prod/workers/maintenance.tfstate': 'infra/cloudflare-releases/maintenance',
  'videoq/prod/workers/support-mail.tfstate': 'infra/cloudflare-releases/support-mail',
  'videoq/prod/identity.tfstate': 'infra/identity',
  'videoq/prod/search-evaluation.tfstate': 'infra/search-evaluation',
};
const EMPTY = crypto.createHash('sha256').update('').digest('hex');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const hmac = (key, value) => crypto.createHmac('sha256', key).update(value).digest();
const encode = value => encodeURIComponent(value).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const safeKey = key => /^[A-Za-z0-9_.\/-]{1,300}$/.test(key) ? key : '<unprintable-key>';

function classify(key) {
  if (key.startsWith('history/')) return 'history';
  if (key.endsWith('.tflock')) return 'lock';
  if (/\.(?:backup|bak)$|\.tfstate\.[^/]+$/.test(key)) return 'backup';
  if (key.endsWith('.tfstate') || STATE_ROOTS[key]) return 'state';
  return 'other';
}
// history/<state-key>/<timestamp>-<uuid>-<sha256>.json (infra/bin/terraform-r2.cjs)
const historyStateKey = key => key.replace(/^history\//, '').replace(/\/[^/]+$/, '');

// SigV4 GET against the S3-compatible endpoint. Only GET is ever signed.
function client({env = process.env, fetchImpl = fetch, now = () => new Date()} = {}) {
  if (!env.TF_STATE_R2_ACCESS_KEY_ID || !env.TF_STATE_R2_SECRET_ACCESS_KEY) throw Error('R2_STATE_CREDENTIALS_REQUIRED');
  return async function get(key, query = {}) {
    const date = now().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const uri = '/' + [BUCKET, ...(key ? key.split('/') : [])].map(encode).join('/');
    const canonicalQuery = Object.keys(query).sort().map(name => `${encode(name)}=${encode(query[name])}`).join('&');
    const headers = {host: HOST, 'x-amz-content-sha256': EMPTY, 'x-amz-date': date};
    const names = Object.keys(headers).sort();
    const canonical = `GET\n${uri}\n${canonicalQuery}\n${names.map(n => `${n}:${headers[n]}\n`).join('')}\n${names.join(';')}\n${EMPTY}`;
    const scope = `${date.slice(0, 8)}/auto/s3/aws4_request`;
    const signing = hmac(hmac(hmac(hmac('AWS4' + env.TF_STATE_R2_SECRET_ACCESS_KEY, date.slice(0, 8)), 'auto'), 's3'), 'aws4_request');
    const signature = hmac(signing, `AWS4-HMAC-SHA256\n${date}\n${scope}\n${sha(canonical)}`).toString('hex');
    headers.authorization = `AWS4-HMAC-SHA256 Credential=${env.TF_STATE_R2_ACCESS_KEY_ID}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`;
    const response = await fetchImpl(`https://${HOST}${uri}${canonicalQuery ? '?' + canonicalQuery : ''}`, {method: 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(30000)});
    // Response bodies may be state; never include them in errors.
    if (!response.ok) throw Error(`R2_READ_FAILED_HTTP_${response.status}`);
    return response.text();
  };
}
const xmlValues = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'g'))].map(match => match[1]
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'));
async function listObjects(get) {
  const objects = [];
  let token;
  do {
    const xml = await get('', {'list-type': '2', ...(token ? {'continuation-token': token} : {})});
    for (const block of xml.match(/<Contents>[\s\S]*?<\/Contents>/g) || []) {
      objects.push({key: xmlValues(block, 'Key')[0], size: Number(xmlValues(block, 'Size')[0]), lastModified: xmlValues(block, 'LastModified')[0]});
    }
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? xmlValues(xml, 'NextContinuationToken')[0] : undefined;
  } while (token);
  return objects;
}

function inspectText(text, root, allowlist) {
  let state;
  try { state = JSON.parse(text); } catch { return {error: 'NOT_JSON'}; }
  try {
    const result = inspectState(state);
    const verdict = root ? applyAllowlist(result.findings, root, allowlist) : {blocked: result.findings, allowed: []};
    return {serial: Number.isInteger(state.serial) ? state.serial : null,
      terraformVersion: /^[0-9.]+$/.test(state.terraform_version || '') ? state.terraform_version : null,
      resources: result.resources, instances: result.instances, findings: verdict.blocked, allowlisted: verdict.allowed, sensitiveNotices: result.notices.length,
      sensitivePaths: [...new Set(result.notices.map(item => `${item.address} ${item.path}`))]};
  } catch { return {error: 'NOT_TERRAFORM_STATE'}; }
}

async function inventory({get, history = false, historyLimit = 1000, allowlist = loadAllowlist()} = {}) {
  const objects = await listObjects(get);
  const counts = {state: 0, lock: 0, history: 0, backup: 0, other: 0};
  for (const object of objects) counts[classify(object.key)] += 1;
  const report = {bucket: BUCKET, counts, missingStateKeys: Object.keys(STATE_ROOTS).filter(key => !objects.some(object => object.key === key)),
    unexpected: objects.filter(object => ['backup', 'other'].includes(classify(object.key))).map(object => ({key: safeKey(object.key), size: object.size, lastModified: object.lastModified})),
    states: [], history: [], historyInspected: 0, historyByState: {}};
  for (const object of objects) {
    if (!['state', 'backup'].includes(classify(object.key))) continue;
    const root = STATE_ROOTS[object.key] || null;
    report.states.push({key: safeKey(object.key), root, kind: classify(object.key), lastModified: object.lastModified, ...inspectText(await get(object.key), root, allowlist)});
  }
  for (const object of objects.filter(item => classify(item.key) === 'history')) {
    const stateKey = historyStateKey(object.key);
    const bucket = report.historyByState[safeKey(stateKey)] ||= {snapshots: 0, oldest: null, newest: null, withFindings: 0, inspected: 0};
    bucket.snapshots += 1;
    if (!bucket.oldest || object.lastModified < bucket.oldest) bucket.oldest = object.lastModified;
    if (!bucket.newest || object.lastModified > bucket.newest) bucket.newest = object.lastModified;
    if (!history || report.historyInspected >= historyLimit) continue;
    report.historyInspected += 1;
    // Snapshots are reported, not allowlisted: they cannot be changed while the bucket lock holds them.
    const result = inspectText(await get(object.key), null, allowlist);
    bucket.inspected += 1;
    if (result.error || result.findings.length) {
      if (result.findings?.length) bucket.withFindings += 1;
      report.history.push({key: safeKey(object.key), stateKey: safeKey(stateKey), lastModified: object.lastModified, error: result.error,
        rules: [...new Set((result.findings || []).map(item => `${item.rule} ${item.address} ${item.path}`))]});
    }
  }
  report.blocked = report.states.reduce((sum, state) => sum + (state.findings?.length || 0) + (state.error ? 1 : 0), 0);
  return report;
}

function markdown(report) {
  const lines = ['## Terraform state secret inventory', '', 'Values are never read into this report; only rule, address and attribute path.', '',
    `Bucket \`${report.bucket}\`: ${Object.entries(report.counts).map(([kind, count]) => `${kind} ${count}`).join(', ')}.`, '',
    '| State key | Root | Serial | Resources | Secret findings | Allowlisted | Other sensitive values |', '|---|---|---:|---:|---:|---:|---:|'];
  for (const state of report.states) lines.push(`| \`${state.key}\` | ${state.root || state.kind} | ${state.serial ?? '-'} | ${state.resources ?? '-'} | ${state.error || state.findings.length} | ${state.allowlisted?.length ?? '-'} | ${state.sensitiveNotices ?? '-'} |`);
  for (const state of report.states) for (const item of state.findings || []) lines.push(`- FOUND \`${state.key}\`: ${item.rule} \`${item.address}\` \`${item.path}\``);
  for (const state of report.states) {
    const paths = state.sensitivePaths || [];
    for (const item of paths.slice(0, 50)) lines.push(`- sensitive (review) \`${state.key}\`: \`${item}\``);
    if (paths.length > 50) lines.push(`- sensitive (review) \`${state.key}\`: ${paths.length - 50} more`);
  }
  if (report.missingStateKeys.length) lines.push('', 'Expected state keys not found: ' + report.missingStateKeys.map(key => `\`${key}\``).join(', '));
  if (report.unexpected.length) lines.push('', 'Backups or other objects (review and record): ' + report.unexpected.map(item => `\`${item.key}\` (${item.lastModified})`).join(', '));
  lines.push('', '| History state key | Snapshots | Oldest | Newest | Inspected | With findings |', '|---|---:|---|---|---:|---:|');
  for (const [key, item] of Object.entries(report.historyByState)) lines.push(`| \`${key}\` | ${item.snapshots} | ${item.oldest} | ${item.newest} | ${item.inspected} | ${item.withFindings} |`);
  for (const item of report.history) lines.push(`- history \`${item.key}\`: ${item.error || item.rules.join('; ')}`);
  return lines.join('\n') + '\n';
}

async function main({env = process.env, fetchImpl = fetch, stdout = text => process.stdout.write(text)} = {}) {
  const report = await inventory({get: client({env, fetchImpl}), history: env.INCLUDE_HISTORY === 'true'});
  const text = markdown(report);
  stdout(text);
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, text);
  return report.blocked ? 1 : 0;
}
if (require.main === module) main().then(code => { process.exitCode = code; }, error => {
  console.error(/^[A-Z0-9_]+$/.test(error.message) ? error.message : 'TERRAFORM_STATE_INVENTORY_FAILED');
  process.exitCode = 2;
});
module.exports = {inventory, markdown, client, listObjects, classify, historyStateKey, main, STATE_ROOTS};
