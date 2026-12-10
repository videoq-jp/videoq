'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const inventory = require('./terraform-state-inventory.cjs');

const objects = {
  'videoq/prod/workers/api.tfstate': {version: 4, serial: 42, terraform_version: '1.15.1', resources: [{mode: 'managed', module: 'module.release', type: 'cloudflare_worker_version', name: 'release',
    instances: [{attributes: {bindings: [{type: 'secret_text', name: 'YOUTUBE_DATA_API_KEY', text: 'PRIVATE_API_KEY'}, {type: 'plain_text', name: 'E', text: 'PRIVATE_PLAIN'}]},
      sensitive_attributes: [[{type: 'get_attr', value: 'bindings'}]]}]}]},
  'videoq/prod/cloudflare.tfstate': {version: 4, serial: 7, resources: [{mode: 'managed', type: 'cloudflare_r2_bucket', name: 'media', instances: [{attributes: {name: 'media'}}]}]},
  'videoq/prod/workers/api.tfstate.tflock': {Info: 'PRIVATE_LOCK'},
  'videoq/prod/identity.tfstate.backup': {version: 4, resources: [{mode: 'managed', type: 'aws_iam_access_key', name: 'k', instances: [{attributes: {secret: 'PRIVATE_IAM'}}]}]},
  'history/videoq/prod/workers/api.tfstate/20261201T000000Z-uuid-hash.json': {version: 4, resources: [{mode: 'managed', type: 'cloudflare_worker_version', name: 'release',
    instances: [{attributes: {bindings: [{type: 'secret_text', name: 'K', text: 'PRIVATE_OLD'}]}}]}]},
  'history/videoq/prod/cloudflare.tfstate/20261202T000000Z-uuid-hash.json': {version: 4, resources: []},
  'notes/PRIVATE@example.com.txt': 'x',
};
function fakeFetch(calls) {
  return async (url, init) => {
    calls.push({url, init});
    const parsed = new URL(url);
    const key = decodeURIComponent(parsed.pathname.replace(/^\/videoq-terraform-state-prod\/?/, ''));
    if (!key) {
      const start = parsed.searchParams.get('continuation-token') === 'page2' ? 4 : 0;
      const keys = Object.keys(objects).slice(start, start + 4);
      const body = keys.map(name => `<Contents><Key>${name}</Key><Size>10</Size><LastModified>2026-12-0${start ? 2 : 1}T00:00:00.000Z</LastModified></Contents>`).join('');
      return {ok: true, status: 200, text: async () => `<ListBucketResult>${body}<IsTruncated>${start ? 'false' : 'true'}</IsTruncated>${start ? '' : '<NextContinuationToken>page2</NextContinuationToken>'}</ListBucketResult>`};
    }
    const value = objects[key];
    return value === undefined ? {ok: false, status: 404, text: async () => 'PRIVATE_ERROR_BODY'} :
      {ok: true, status: 200, text: async () => typeof value === 'string' ? value : JSON.stringify(value)};
  };
}
const env = {TF_STATE_R2_ACCESS_KEY_ID: 'KEYID', TF_STATE_R2_SECRET_ACCESS_KEY: 'PRIVATE_R2_SECRET'};

test('inventory reports secret-bearing attributes per state key without values, using GET only', async () => {
  const calls = [];
  let text = '';
  const code = await inventory.main({env: {...env, INCLUDE_HISTORY: 'true'}, fetchImpl: fakeFetch(calls), stdout: value => { text += value; }});
  assert.equal(code, 1, 'a current state with secret material fails the scheduled check');
  assert.ok(calls.every(call => call.init.method === 'GET'));
  assert.ok(calls.every(call => /^AWS4-HMAC-SHA256 Credential=KEYID\//.test(call.init.headers.authorization)));
  assert.ok(!calls.some(call => call.url.includes('.tflock')), 'lock objects are counted, never read');
  assert.match(text, /FOUND `videoq\/prod\/workers\/api.tfstate`: secret-binding-value `module.release.cloudflare_worker_version.release` `bindings\[0\].text`/);
  assert.match(text, /FOUND `videoq\/prod\/identity.tfstate.backup`: secret-attribute `aws_iam_access_key.k` `secret`/);
  assert.match(text, /sensitive \(review\) `videoq\/prod\/workers\/api.tfstate`: `module.release.cloudflare_worker_version.release bindings\[1\].text`/);
  assert.match(text, /history `history\/videoq\/prod\/workers\/api.tfstate\/20261201T000000Z-uuid-hash.json`: secret-binding-value/);
  assert.match(text, /\| `videoq\/prod\/workers\/api.tfstate` \| 1 \|/);
  assert.match(text, /Expected state keys not found: .*`videoq\/prod\/terraform.tfstate`/);
  assert.match(text, /`<unprintable-key>`/);
  assert.doesNotMatch(text, /PRIVATE|example\.com/);
});

test('history snapshots are only counted unless explicitly requested', async () => {
  const calls = [];
  const report = await inventory.inventory({get: inventory.client({env, fetchImpl: fakeFetch(calls)}), history: false, allowlist: []});
  assert.equal(report.historyInspected, 0);
  assert.equal(report.historyByState['videoq/prod/workers/api.tfstate'].snapshots, 1);
  assert.ok(!calls.some(call => call.url.includes('/history/')));
  assert.equal(report.counts.lock, 1);
  assert.equal(report.counts.backup, 1);
});

test('read failures never surface response bodies and credentials are required', async () => {
  await assert.rejects(inventory.client({env, fetchImpl: async () => ({ok: false, status: 403, text: async () => 'PRIVATE'})})('videoq/prod/terraform.tfstate'), /^Error: R2_READ_FAILED_HTTP_403$/);
  assert.throws(() => inventory.client({env: {}}), /R2_STATE_CREDENTIALS_REQUIRED/);
  assert.equal(inventory.classify('videoq/prod/terraform.tfstate'), 'state');
  assert.equal(inventory.classify('videoq/prod/terraform.tfstate.backup'), 'backup');
  assert.equal(inventory.historyStateKey('history/videoq/prod/terraform.tfstate/x.json'), 'videoq/prod/terraform.tfstate');
});
