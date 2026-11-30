import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

// Execute the actual entry with only its existing SPA delegate substituted.
// Production-entry HTTP and static asset routing are checked by the producer's
// local workerd smoke, separately from these precise boundary assertions.
const source = await readFile(new URL('../worker/retained-spa.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2024 } }).outputText;
function fixture(profile = 'bridge-spa', body = '<div id="root"></div>', headers = { 'Content-Type': 'text/html', 'Content-Security-Policy': "script-src 'self'", 'X-Frame-Options': 'DENY' }) {
  const calls = [];
  const exports = {};
  const env = { VERSION: { id: 'release-v2', tag: 'private-tag', timestamp: 'private-time' }, SECRET: 'private-secret' };
  runInNewContext(code, { exports, VIDEOQ_SPA_PROFILE: profile, URL, Response,
    require: (name) => name.endsWith('_headers') ? { __esModule: true, default: "/*\n  Content-Security-Policy: script-src 'self'\n  X-Frame-Options: DENY\n" } : ({ __esModule: true, default: { fetch: async (request, received) => {
      calls.push({ request, env: received }); return new Response(request.method === 'HEAD' ? null : body, { headers });
    } } }),
  });
  return { env, calls, fetch: (path, init) => exports.default.fetch(new Request('https://web.test' + path, init), env) };
}
for (const profile of ['bridge-spa', 'recovery-spa']) test(`${profile} health reports only actual version/profile; HEAD is empty`, async () => {
  const f = fixture(profile);
  const response = await f.fetch('/__health/web');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { status: 'ok', release: 'release-v2', profile });
  assert.equal(await (await f.fetch('/__health/web', { method: 'HEAD' })).text(), '');
  assert.equal(f.calls.length, 0);
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
    const rejected = await f.fetch('/__health/web', { method });
    assert.equal(rejected.status, 405); assert.equal(await rejected.text(), '');
  }
});
test('HTML delegates unchanged requests, preserves CSP/security and discards cache validators', async () => {
  const f = fixture('bridge-spa', '<div id="root"></div>', { 'Content-Type': 'text/html', ETag: 'old', 'Last-Modified': 'old', 'Cache-Control': 'public, max-age=0', 'Content-Security-Policy': "script-src 'self'", 'X-Frame-Options': 'DENY' });
  for (const method of ['GET', 'HEAD']) {
    const response = await f.fetch('/share/token.with.dot', { method, headers: { Cookie: 'private-cookie', Authorization: 'private-auth' } });
    assert.equal(response.headers.get('X-VideoQ-Release'), 'release-v2');
    assert.equal(response.headers.get('X-VideoQ-Profile'), 'bridge-spa');
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(response.headers.get('Content-Security-Policy'), "script-src 'self'");
    assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
    assert.equal(response.headers.get('ETag'), null); assert.equal(response.headers.get('Last-Modified'), null);
    assert.doesNotMatch(await response.text(), /private-/);
  }
  assert.equal(f.calls.length, 2); assert.equal(f.calls[0].env, f.env);
  assert.equal(f.calls[0].request.headers.get('Cookie'), 'private-cookie');
});
test('non-HTML bytes/cache and mutation delegation are not replaced by health or HTML', async () => {
  const f = fixture('recovery-spa', 'asset', { 'Content-Type': 'application/javascript', 'Cache-Control': 'public, max-age=31536000, immutable' });
  const response = await f.fetch('/assets/example.js');
  assert.equal(await response.text(), 'asset');
  assert.match(response.headers.get('Cache-Control'), /immutable/);
  assert.equal(response.headers.get('X-VideoQ-Release'), null);
  await f.fetch('/__events/landing', { method: 'POST', body: 'example' });
  assert.equal(f.calls[1].request.method, 'POST');
});
test('invalid profile or absent version fails closed without exposing metadata', async () => {
  for (const profile of ['rsc', undefined, 'unknown']) {
    const f = fixture(profile === undefined ? null : profile);
    assert.equal((await f.fetch('/__health/web')).status, 503); assert.equal(f.calls.length, 0);
  }
  const f = fixture(); f.env.VERSION.id = '';
  const response = await f.fetch('/login');
  assert.equal(response.status, 503); assert.doesNotMatch(await response.text(), /private-/); assert.equal(f.calls.length, 0);
});
