// Validate the cloud public-document build behind the real nginx/Node image.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
const image = process.argv[2];
assert.ok(image, 'Provide an image containing the cloud public-document build');
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const network = `videoq-navigation-${randomUUID()}`;
const files = mkdtempSync(resolve(tmpdir(), 'videoq-navigation-'));
mkdirSync(resolve(files, 'scripts/fixtures'), { recursive: true });
copyFileSync(resolve(import.meta.dirname, 'fixtures/rsc-api.mjs'), resolve(files, 'scripts/fixtures/rsc-api.mjs'));
copyFileSync(resolve(import.meta.dirname, 'performance-fixtures.mjs'), resolve(files, 'scripts/performance-fixtures.mjs'));
writeFileSync(resolve(files, 'api.mjs'), `import {createServer} from 'node:http';
import api from './scripts/fixtures/rsc-api.mjs';
createServer(async (request, response) => {
 const result = await api.fetch(new Request('http://fixture' + request.url, {headers: request.headers}));
 response.writeHead(result.status, Object.fromEntries(result.headers)); response.end(Buffer.from(await result.arrayBuffer()));
}).listen(3000, '0.0.0.0');`);
let apiId, webId;
try {
  docker('network', 'create', network);
  apiId = docker('run', '-d', '--network', network, '--network-alias', 'fixture-api', '--mount', `type=bind,source=${files},target=/fixture,readonly`, '--entrypoint', 'node', image, '/fixture/api.mjs');
  webId = docker('run', '-d', '--network', network, '-p', '127.0.0.1::80', '-e', 'VIDEOQ_API_ORIGIN=http://fixture-api:3000', image);
  const origin = `http://${docker('port', webId, '80/tcp')}`;
  let ready = false;
  for (let i = 0; i < 50; i++) {
    try { ready = (await fetch(origin + '/health')).ok; } catch { /* starting */ }
    if (ready) break;
    await delay(100);
  }
  assert.ok(ready, 'web starts');
  const main = html => html.match(/<main\b[\s\S]*?<\/main>/)?.[0];
  for (const path of ['/guides', '/en/terms', '/guides.html']) {
    const anonymous = await fetch(origin + path), original = await anonymous.text();
    assert.equal(anonymous.status, 200); assert.equal(anonymous.headers.get('x-videoq-renderer'), null);
    const unrelated = await fetch(origin + path, { headers: { Cookie: 'tracking=better-auth.session_token=admin' } });
    assert.equal(unrelated.headers.get('x-videoq-renderer'), null); assert.equal(await unrelated.text(), original);
    const signed = await fetch(origin + path, { headers: { Cookie: 'theme=dark; better-auth.session_token=admin' } });
    assert.equal(signed.status, 200); assert.equal(signed.headers.get('x-videoq-renderer'), 'rsc');
    assert.equal(signed.headers.get('cache-control'), 'private, no-store');
    const html = await signed.text();
    assert.match(html, /data-public-logout=/); assert.equal(main(html), main(original));
    const later = await fetch(origin + path); assert.equal(await later.text(), original);
  }
  docker('stop', '-t', '1', apiId);
  const unavailable = await fetch(origin + '/en/terms', { headers: { Cookie: 'theme=dark; better-auth.session_token=admin' } });
  assert.equal(unavailable.status, 200); assert.equal(unavailable.headers.get('x-videoq-navigation'), 'unavailable');
  assert.ok(main(await unavailable.text()));
  const anonymous = await fetch(origin + '/en/terms'); assert.equal(anonymous.status, 200); assert.equal(anonymous.headers.get('x-videoq-renderer'), null);
  console.log('nginx static/private routing, unchanged articles, anonymous isolation and API-outage readability passed');
} finally {
  if (webId) docker('rm', '-f', webId);
  if (apiId) docker('rm', '-f', apiId);
  try { docker('network', 'rm', network); } finally { rmSync(files, { recursive: true, force: true }); }
}
