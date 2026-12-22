'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const archive = require('./terraform-state-archive-inventory.cjs');

// Synthetic state only. Every value contains PRIVATE so leaks are detectable.
const ssm = value => ({version: 4, serial: 3, resources: [{mode: 'managed', type: 'aws_ssm_parameter', name: 'db', instances: [{attributes: {name: '/videoq/db', value}}]}]});
const iam = {version: 4, serial: 9, resources: [{mode: 'managed', module: 'module.ci', type: 'aws_iam_access_key', name: 'deploy', instances: [{attributes: {id: 'AKIAEXAMPLE', secret: 'PRIVATE_IAM'}}]}]};
const clean = {version: 4, serial: 10, resources: [{mode: 'managed', type: 'aws_s3_bucket', name: 'b', instances: [{attributes: {bucket: 'b'}}]}]};

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-inventory-'));
  const files = {'v1.json': ssm('PRIVATE_DB_1'), 'v2.json': ssm('PRIVATE_DB_2'), 'v3.json': clean, 'i1.json': iam, 'bad.json': 'PRIVATE not json'};
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), typeof body === 'string' ? body : JSON.stringify(body));
  const manifest = path.join(dir, 'manifest.tsv');
  fs.writeFileSync(manifest, ['key\tversion_id\tlast_modified\tfile',
    'videoq/prod/terraform.tfstate\tVER1\t2026-08-03T00:00:00Z\tv1.json',
    'videoq/prod/terraform.tfstate\tVER2\t2026-11-23T00:00:00Z\tv2.json',
    'videoq/prod/terraform.tfstate\tVER3\t2026-11-24T00:00:00Z\tv3.json',
    'videoq/prod/identity.tfstate\tIVER1\t2026-07-01T00:00:00Z\ti1.json',
    'videoq/prod/identity.tfstate\tIVER2\t2026-07-02T00:00:00Z\tbad.json',
    'videoq/prod/identity.tfstate\tIVER3\t2026-07-03T00:00:00Z\tmissing.json', ''].join('\n'));
  return {dir, manifest};
}

test('reports secret attributes per state key with versions and period, never values', () => {
  const {dir, manifest} = fixture();
  let text = '';
  const json = path.join(dir, 'out.json');
  const code = archive.main([manifest, '--json', json], {stdout: value => { text += value; }});
  assert.equal(code, 1);
  assert.match(text, /\| `videoq\/prod\/terraform.tfstate` \| 3 \| 2026-08-03T00:00:00.000Z \| 2026-11-24T00:00:00.000Z \| 1 \| 0 \|/);
  assert.match(text, /FOUND `videoq\/prod\/terraform.tfstate`: \S+ `aws_ssm_parameter.db` `value` in 2 version\(s\), 2026-08-03T00:00:00.000Z to 2026-11-23T00:00:00.000Z/);
  assert.match(text, /FOUND `videoq\/prod\/identity.tfstate`: \S+ `module.ci.aws_iam_access_key.deploy` `secret`/);
  assert.match(text, /unparsed `videoq\/prod\/identity.tfstate` version `IVER2`: NOT_JSON/);
  assert.match(text, /unparsed `videoq\/prod\/identity.tfstate` version `IVER3`: UNREADABLE/);
  assert.match(text, /- \[ \] `module.ci.aws_iam_access_key.deploy` `secret` .*Deactivate and delete the IAM access key/);
  assert.match(text, /- \[ \] `aws_ssm_parameter.db` `value` .*encryption keys need a key-rotation plan/);
  const written = fs.readFileSync(json, 'utf8');
  assert.equal(fs.statSync(json).mode & 0o077, 0);
  for (const output of [text, written]) assert.doesNotMatch(output, /PRIVATE/);
  fs.rmSync(dir, {recursive: true});
});

test('clean archives exit 0 and the manifest is validated', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-inventory-'));
  fs.writeFileSync(path.join(dir, 'c.json'), JSON.stringify(clean));
  fs.writeFileSync(path.join(dir, 'm.tsv'), 'k\tv\t2026-01-01T00:00:00Z\tc.json\n');
  let text = '';
  assert.equal(archive.main([path.join(dir, 'm.tsv')], {stdout: value => { text += value; }}), 0);
  assert.match(text, /No secret attributes found/);
  assert.throws(() => archive.parseManifest('a\tb\n'), /MANIFEST_LINE_1_NEEDS_4_COLUMNS/);
  assert.throws(() => archive.parseManifest('a\tb\tnot-a-date\tf\n'), /MANIFEST_LINE_1_BAD_DATE/);
  assert.throws(() => archive.main([]), /USAGE_MANIFEST_REQUIRED/);
  fs.rmSync(dir, {recursive: true});
});

test('guidance is chosen by resource type, including modules, indexes and data sources', () => {
  assert.equal(archive.typeOf('module.a.module.b.aws_ssm_parameter.app["x"]'), 'aws_ssm_parameter');
  assert.equal(archive.typeOf('data.cloudflare_api_token.t (deposed)'), 'cloudflare_api_token');
  assert.equal(archive.typeOf('output.token'), 'output');
  assert.match(archive.guidanceFor('module.release.cloudflare_worker_version.release'), /wrangler secret put/);
  assert.match(archive.guidanceFor('foo_bar.x'), /Identify the issuer/);
});
