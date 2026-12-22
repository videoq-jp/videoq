'use strict';
// Static check of Terraform configuration for the "Terraform never holds secret
// values" design constraint (#1971). The plan/state guard
// (terraform-secret-guard.cjs) needs provider credentials and a plan; this lint
// runs on every pull request without credentials and catches the patterns that
// would put a secret value into a plan or state before any plan is made:
//   - a root variable or output named like a secret that is not `ephemeral = true`
//   - a data source that reads a secret value (stored in state on every refresh)
//   - a resource that generates a secret (random_password, tls_private_key, ...)
//   - a non-write-only secret argument set in configuration (use `*_wo`)
// It reports only file, line, block address and rule. It never prints values.
// Policy: docs/operations/terraform-secrets.md
const fs = require('node:fs');
const path = require('node:path');
const {SECRET_NAME} = require('./terraform-secret-guard.cjs');

const SECRET_DATA_SOURCES = new Set([
  'aws_ssm_parameter', 'aws_ssm_parameters_by_path', 'aws_secretsmanager_secret_version',
  'aws_secretsmanager_random_password', 'aws_kms_secrets', 'aws_kms_secret',
  'cloudflare_api_token', 'cloudflare_account_token',
]);
const SECRET_RESOURCES = new Set([
  'random_password', 'tls_private_key', 'aws_iam_access_key', 'cloudflare_api_token', 'cloudflare_account_token',
]);
// Non-write-only arguments that carry the secret value itself.
const SECRET_ARGUMENTS = {
  aws_ssm_parameter: ['value'],
  aws_secretsmanager_secret_version: ['secret_string', 'secret_binary'],
  aws_db_instance: ['password'],
  aws_rds_cluster: ['master_password'],
  cloudflare_secrets_store_secret: ['value'],
  cloudflare_workers_secret: ['secret_text'],
};

function stripComments(source) {
  // Replace comments with spaces, preserving newlines and string contents.
  let out = '', i = 0, inString = false;
  while (i < source.length) {
    const c = source[i], n = source[i + 1];
    if (inString) {
      out += c;
      if (c === '\\') { out += n ?? ''; i += 2; continue; }
      if (c === '"') inString = false;
      i += 1; continue;
    }
    if (c === '"') { inString = true; out += c; i += 1; continue; }
    if (c === '#' || (c === '/' && n === '/')) {
      while (i < source.length && source[i] !== '\n') { out += ' '; i += 1; }
      continue;
    }
    if (c === '/' && n === '*') {
      i += 2; out += '  ';
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) { out += source[i] === '\n' ? '\n' : ' '; i += 1; }
      i += 2; out += '  '; continue;
    }
    out += c; i += 1;
  }
  return out;
}

// Top-level blocks: {kind, labels, body, line}. Nested braces are matched,
// ignoring braces inside strings (heredocs are rare in this repository and only
// affect nested depth if unbalanced).
function topLevelBlocks(source) {
  const text = stripComments(source);
  const blocks = [];
  const header = /^([a-z_]+)((?:\s+"[^"\n]*")*)\s*\{/gm;
  let match;
  while ((match = header.exec(text))) {
    let depth = 1, i = header.lastIndex, inString = false;
    for (; i < text.length && depth > 0; i += 1) {
      const c = text[i];
      if (inString) { if (c === '\\') i += 1; else if (c === '"') inString = false; continue; }
      if (c === '"') inString = true; else if (c === '{') depth += 1; else if (c === '}') depth -= 1;
    }
    const labels = [...match[2].matchAll(/"([^"]*)"/g)].map(m => m[1]);
    blocks.push({kind: match[1], labels, body: text.slice(header.lastIndex, i - 1), line: text.slice(0, match.index).split('\n').length});
    header.lastIndex = i;
  }
  return blocks;
}

// Top-level (depth 0) arguments of a block body: name -> raw expression start.
function topLevelArguments(body) {
  const args = new Map();
  let depth = 0, inString = false, lineStart = true;
  for (let i = 0; i < body.length; i += 1) {
    const c = body[i];
    if (inString) { if (c === '\\') i += 1; else if (c === '"') inString = false; continue; }
    if (depth === 0 && lineStart) {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_-]*)\s*=(?!=)\s*([^\n]*)/.exec(body.slice(i));
      if (m && !args.has(m[1])) args.set(m[1], m[2].trim());
    }
    lineStart = c === '\n';
    if (c === '"') inString = true;
    else if (c === '{' || c === '[' || c === '(') depth += 1;
    else if (c === '}' || c === ']' || c === ')') depth -= 1;
  }
  return args;
}

function lintSource(source, file) {
  const findings = [];
  const add = (rule, block, detail) => findings.push({file, line: block.line, rule, address: [block.kind, ...block.labels].join('.'), detail});
  for (const block of topLevelBlocks(source)) {
    const args = topLevelArguments(block.body);
    const [type, name] = block.labels;
    if ((block.kind === 'variable' || block.kind === 'output') && SECRET_NAME.test(type || '') && args.get('ephemeral') !== 'true') {
      add(`secret-${block.kind}`, block, 'declare it with ephemeral = true, or pass a reference (ID, name or ARN) instead');
    }
    if (block.kind === 'data' && SECRET_DATA_SOURCES.has(type)) {
      add('secret-data-source', block, 'data source results are stored in state; refer to the secret by name or ARN, or use an ephemeral resource');
    }
    if (block.kind === 'resource' && SECRET_RESOURCES.has(type)) {
      add('secret-resource', block, 'this resource stores the generated secret in state; create it outside Terraform or use an ephemeral resource');
    }
    if (block.kind === 'resource' && SECRET_ARGUMENTS[type]) {
      for (const argument of SECRET_ARGUMENTS[type]) {
        if (args.has(argument)) add('secret-argument', {...block, labels: [type, name]}, `${argument} is stored in state; use ${argument}_wo with ${argument}_wo_version`);
      }
    }
  }
  return findings;
}

function terraformFiles(root) {
  const files = [];
  for (const entry of fs.readdirSync(root, {withFileTypes: true})) {
    if (entry.name === '.terraform' || entry.name === 'node_modules') continue;
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) files.push(...terraformFiles(full));
    else if (entry.name.endsWith('.tf')) files.push(full);
  }
  return files.sort();
}

function lintTree(root) {
  return terraformFiles(root).flatMap(file => lintSource(fs.readFileSync(file, 'utf8'), path.relative(process.cwd(), file)));
}

function main(argv = process.argv.slice(2), out = process.stdout, err = process.stderr) {
  const roots = argv.length ? argv : ['infra'];
  const findings = roots.flatMap(lintTree);
  for (const f of findings) err.write(`BLOCKED ${f.rule} ${f.file}:${f.line} ${f.address}: ${f.detail}\n`);
  if (findings.length) {
    err.write(`Terraform secret config lint: ${findings.length} finding(s). Policy: docs/operations/terraform-secrets.md\n`);
    return 1;
  }
  out.write(`Terraform secret config lint: no findings in ${roots.join(', ')}\n`);
  return 0;
}

if (require.main === module) process.exitCode = main();
module.exports = {lintSource, lintTree, topLevelBlocks, topLevelArguments, main};
