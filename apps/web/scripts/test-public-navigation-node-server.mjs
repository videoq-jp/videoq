import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRendererServer } from './rsc-node-server.mjs';
import api from './fixtures/rsc-api.mjs';
let server, origin;
const requests = [];
before(async () => {
  server = await createRendererServer({ apiOrigin: 'https://api.example.test', release: 'public-navigation-test', environment: 'test', fetchApi(request) { requests.push(request.url); return api.fetch(request); } });
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
const main = html => html.match(/<main\b[\s\S]*?<\/main>/)?.[0];
const header = html => html.match(/<header\b[\s\S]*?<\/header>/)?.[0];

test('anonymous and unrelated-cookie public documents stay static without API calls', async () => {
  const start = requests.length;
  for (const path of ['/guides', '/en/terms', '/en/guides/online-course-questions', '/guides.html']) {
    const response = await fetch(origin + path, { headers: { Cookie: 'unrelated=better-auth.session_token=member' } });
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('cache-control'), 'no-cache');
    assert.doesNotMatch(header(await response.text()), /data-public-logout=/);
  }
  assert.equal(requests.length, start);
});

test('request-scoped mastheads preserve static content and isolate user roles and locales', async () => {
  const baselines = Object.fromEntries(await Promise.all(['/guides', '/en/terms'].map(async path => [path, await (await fetch(origin + path)).text()])));
  const cases = ['/guides', '/en/terms'].flatMap(path => ['member', 'admin', 'expired'].map(role => ({ path, role })));
  await Promise.all(cases.map(async ({ path, role }) => {
    const response = await fetch(origin + path, { headers: { Cookie: `better-auth.session_token=${role}` } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('etag'), null);
    const html = await response.text(), masthead = header(html), prefix = path.startsWith('/en/') ? '/en' : '';
    assert.equal(main(html), main(baselines[path]));
    assert.equal((html.match(/<script\b/g) ?? []).length, (baselines[path].match(/<script\b/g) ?? []).length);
    assert.equal(masthead.includes('data-public-logout='), role !== 'expired');
    assert.equal(masthead.includes(`href="${prefix}/admin"`), role === 'admin');
    if (role !== 'expired') { assert.ok(masthead.includes(`data-public-logout="${prefix}/login"`)); assert.ok(masthead.includes(prefix ? 'Log out' : 'ログアウト')); }
    assert.doesNotMatch(html, /must-not-be-serialized/);
  }));
  const response = await fetch(origin + '/guides');
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  assert.equal(await response.text(), baselines['/guides']);
});

test('personalized document HEAD, file aliases and failures keep safe private responses', async () => {
  const head = await fetch(origin + '/en/terms', { method: 'HEAD', headers: { Cookie: 'better-auth.session_token=admin' } });
  assert.equal(head.status, 200); assert.equal(head.headers.get('cache-control'), 'private, no-store'); assert.equal(await head.text(), '');
  const alias = await fetch(origin + '/guides.html', { headers: { Cookie: 'better-auth.session_token=member' } });
  assert.equal(alias.status, 200); assert.match(header(await alias.text()), /data-public-logout=/);
  for (const [path, role, status] of [['/guides/does-not-exist', 'member', 404]]) {
    const response = await fetch(origin + path, { headers: { Cookie: `better-auth.session_token=${role}` } });
    assert.equal(response.status, status); assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.doesNotMatch(await response.text(), /private upstream|must-not-be-serialized/);
  }
});

test('an auth outage leaves the public article readable without exposing admin navigation', async () => {
  for (const role of ['unavailable', 'denied']) {
    const response = await fetch(origin + '/en/terms', { headers: { Cookie: `better-auth.session_token=${role}` } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('x-videoq-navigation'), 'unavailable');
    const html = await response.text();
    assert.ok(main(html)); assert.doesNotMatch(header(html), /href="\/en\/admin"/);
    assert.doesNotMatch(html, /private authorization|private upstream|must-not-be-serialized/);
  }
  const slash = await fetch(origin + '/en/terms/?source=test', { headers: { Cookie: 'better-auth.session_token=member' }, redirect: 'manual' });
  assert.equal(slash.status, 301); assert.equal(slash.headers.get('location'), '/en/terms?source=test');
});

test('oversized and malformed static templates fail closed without returning their body', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'videoq-navigation-template-'));
  const instance = await createRendererServer({ apiOrigin: 'https://api.example.test', release: 'bounded-template-test', dist: directory, fetchApi: request => api.fetch(request) });
  instance.listen(0, '127.0.0.1'); await once(instance, 'listening');
  try {
    for (const contents of ['x'.repeat(1024 * 1024 + 1), '<html><body>missing masthead contract</body></html>']) {
      await writeFile(join(directory, 'guides.html'), contents);
      const response = await fetch(`http://127.0.0.1:${instance.address().port}/guides`, { headers: { Cookie: 'better-auth.session_token=member' } });
      assert.equal(response.status, 503); assert.equal(response.headers.get('cache-control'), 'private, no-store');
      assert.equal(await response.text(), 'Temporarily unavailable');
    }
  } finally { instance.closeAllConnections(); await new Promise(resolve => instance.close(resolve)); await rm(directory, { recursive: true, force: true }); }
});
