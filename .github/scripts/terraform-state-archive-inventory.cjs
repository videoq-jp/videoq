'use strict';
// Offline, value-free inventory of archived Terraform state versions (#1973).
// A human downloads old state versions (for example every version of the legacy
// AWS S3 state bucket) into a private `umask 077` directory and writes a
// manifest. This script parses each listed file locally and reports, per state
// key, which secret-bearing attributes were present in which versions and
// during which period, followed by a rotation checklist. It makes no network
// request, never prints a value and never modifies or deletes a file.
//
// Usage:
//   node .github/scripts/terraform-state-archive-inventory.cjs <manifest.tsv> [--json <out.json>]
// Manifest (tab separated, header optional, paths relative to the manifest):
//   <state-key>\t<version-id>\t<last-modified ISO 8601>\t<local file>
// Runbook: docs/operations/terraform-secrets.md ("Archived state versions")
const fs = require('node:fs');
const path = require('node:path');
const {inspectState} = require('./terraform-secret-guard.cjs');

const SAFE = /^[A-Za-z0-9_.\/:+@=-]{1,300}$/;
const safe = value => SAFE.test(String(value)) ? String(value) : '<unprintable>';

// Rotation guidance by resource type. Order matters: the first match wins.
const GUIDANCE = [
  {match: /^aws_iam_access_key$/, action: 'Deactivate and delete the IAM access key (aws iam update-access-key --status Inactive, then delete-access-key); confirm no workload still uses it.'},
  {match: /^aws_ssm_parameter$|^aws_secretsmanager_/, action: 'Rotate every secret stored in this parameter at its issuer (database password, payment, mail, storage credentials), write the new value with value_wo, redeploy, then revoke the old value. Signing or encryption keys need a key-rotation plan that keeps existing data decryptable.'},
  {match: /^cloudflare_worker(s)?_(version|script)$/, action: 'Reissue the API key or token held by the secret binding at its provider, update it with wrangler secret put, then delete the old key.'},
  {match: /^cloudflare_(api_token|account_token)$/, action: 'Roll or delete the Cloudflare API token (see infra/CLOUDFLARE_TOKEN_ROTATION.md).'},
  {match: /^(random_password|random_string|tls_private_key)$/, action: 'Replace the generated value (taint/replace the resource) and rotate every consumer of it.'},
  {match: /^output$/, action: 'Identify the secret behind the output, rotate it at its issuer, and remove the output.'},
  {match: /.*/, action: 'Identify the issuer of this attribute, rotate or revoke it there, and record the date.'},
];
const typeOf = address => {
  if (address.startsWith('output.')) return 'output';
  // <module path>.[data.]<type>.<name>[index]: the type is the second-to-last segment.
  const parts = address.replace(/ \(deposed\)$/, '').replace(/\[[^\]]*\]$/, '').split('.');
  return parts[parts.length - 2] || '';
};
const guidanceFor = address => GUIDANCE.find(item => item.match.test(typeOf(address))).action;

function parseManifest(text) {
  const rows = [];
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const cells = line.split('\t');
    if (index === 0 && cells[0] === 'key') continue;
    if (cells.length !== 4 || cells.some(cell => !cell)) throw Error(`MANIFEST_LINE_${index + 1}_NEEDS_4_COLUMNS`);
    const [key, versionId, lastModified, file] = cells;
    if (Number.isNaN(Date.parse(lastModified))) throw Error(`MANIFEST_LINE_${index + 1}_BAD_DATE`);
    rows.push({key, versionId, lastModified: new Date(lastModified).toISOString(), file});
  }
  return rows;
}

function inspectFile(file, readFile = fs.readFileSync) {
  let text;
  try { text = readFile(file, 'utf8'); } catch { return {error: 'UNREADABLE'}; }
  let state;
  try { state = JSON.parse(text); } catch { return {error: 'NOT_JSON'}; }
  try {
    const result = inspectState(state);
    return {serial: Number.isInteger(state.serial) ? state.serial : null, findings: result.findings, sensitive: result.notices.length};
  } catch { return {error: 'NOT_TERRAFORM_STATE'}; }
}

function inventory(rows, {baseDir = '.', readFile} = {}) {
  const states = {};
  for (const row of rows) {
    const entry = states[safe(row.key)] ||= {versions: 0, oldest: null, newest: null, errors: [], items: {}};
    entry.versions += 1;
    if (!entry.oldest || row.lastModified < entry.oldest) entry.oldest = row.lastModified;
    if (!entry.newest || row.lastModified > entry.newest) entry.newest = row.lastModified;
    const result = inspectFile(path.resolve(baseDir, row.file), readFile);
    if (result.error) { entry.errors.push({versionId: safe(row.versionId), error: result.error}); continue; }
    for (const finding of result.findings) {
      const id = `${finding.rule} ${finding.address} ${finding.path}`;
      const item = entry.items[id] ||= {rule: finding.rule, address: finding.address, path: finding.path, versions: [], first: null, last: null};
      if (!item.versions.includes(safe(row.versionId))) item.versions.push(safe(row.versionId));
      if (!item.first || row.lastModified < item.first) item.first = row.lastModified;
      if (!item.last || row.lastModified > item.last) item.last = row.lastModified;
    }
  }
  const findings = Object.values(states).reduce((sum, entry) => sum + Object.keys(entry.items).length, 0);
  return {states, findings};
}

function markdown(report) {
  const lines = ['## Archived Terraform state inventory', '', 'Values are never read into this report; only rule, address, attribute path, version IDs and dates.', '',
    '| State key | Versions | Oldest | Newest | Secret attributes | Unparsed |', '|---|---:|---|---|---:|---:|'];
  for (const [key, entry] of Object.entries(report.states)) lines.push(`| \`${key}\` | ${entry.versions} | ${entry.oldest} | ${entry.newest} | ${Object.keys(entry.items).length} | ${entry.errors.length} |`);
  for (const [key, entry] of Object.entries(report.states)) {
    for (const item of Object.values(entry.items)) lines.push(`- FOUND \`${key}\`: ${item.rule} \`${item.address}\` \`${item.path}\` in ${item.versions.length} version(s), ${item.first} to ${item.last}`);
    for (const item of entry.errors) lines.push(`- unparsed \`${key}\` version \`${item.versionId}\`: ${item.error}`);
  }
  lines.push('', '## Rotation checklist', '', 'Record each date in the private tracker, not in this repository.', '');
  const seen = new Set();
  for (const [key, entry] of Object.entries(report.states)) for (const item of Object.values(entry.items)) {
    const id = `${item.address} ${item.path}`;
    if (seen.has(id)) continue;
    seen.add(id);
    lines.push(`- [ ] \`${item.address}\` \`${item.path}\` (from \`${key}\`): ${guidanceFor(item.address)}`);
    lines.push('  - [ ] rotated or revoked on: ____  - [ ] old value confirmed unusable');
  }
  if (!seen.size) lines.push('- No secret attributes found; record the inspected period and decide whether to keep the archive.');
  lines.push('- [ ] Decide for each archived version: delete, or keep with a reason and owner.',
    '- [ ] Confirm bucket encryption and the list of principals and CI that can read it.',
    '- [ ] Delete the local download directory after recording the result.');
  return lines.join('\n') + '\n';
}

function main(argv = process.argv.slice(2), {stdout = text => process.stdout.write(text), readFile, writeFile = fs.writeFileSync} = {}) {
  const manifest = argv[0];
  if (!manifest || manifest.startsWith('-')) throw Error('USAGE_MANIFEST_REQUIRED');
  const jsonIndex = argv.indexOf('--json');
  const rows = parseManifest((readFile || fs.readFileSync)(manifest, 'utf8'));
  const report = inventory(rows, {baseDir: path.dirname(manifest), readFile});
  stdout(markdown(report));
  if (jsonIndex > 0) writeFile(argv[jsonIndex + 1], JSON.stringify(report, null, 2) + '\n', {mode: 0o600});
  return report.findings ? 1 : 0;
}
if (require.main === module) {
  try { process.exitCode = main(); } catch (error) {
    console.error(/^[A-Z0-9_]+$/.test(error.message) ? error.message : 'TERRAFORM_STATE_ARCHIVE_INVENTORY_FAILED');
    process.exitCode = 2;
  }
}
module.exports = {parseManifest, inspectFile, inventory, markdown, main, guidanceFor, typeOf};
