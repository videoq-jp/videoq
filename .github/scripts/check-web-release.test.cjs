const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkWebRelease } = require('./check-web-release.cjs');

function spaFixture(profile = 'spa', change = {}) {
  return async request => {
    assert.equal(request.method, 'GET'); assert.equal(request.headers.get('Cookie'), null);
    assert.equal(request.headers.get('Authorization'), null); assert.equal(request.redirect, 'error');
    const path = new URL(request.url).pathname;
    if (change[path]) return change[path]();
    if (path === '/__health/web') return Response.json({ status: 'ok', release: 'release-v2', profile }, { headers: { 'Cache-Control': 'no-store' } });
    if (path === '/assets/entry-abcdefgh.js') return new Response('export default 1', { headers: { 'Content-Type': 'application/javascript', 'Cache-Control': 'public, max-age=31536000, immutable' } });
    const headers = { 'X-VideoQ-Release': 'release-v2', 'X-VideoQ-Profile': profile, 'Cache-Control': 'private, no-store', 'Content-Type': 'text/html', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'", 'X-Content-Type-Options': 'nosniff' };
    if (path === '/login') return new Response('<html><div id="root"></div><script type="module" src="/assets/entry-abcdefgh.js"></script></html>', { headers });
    return new Response('<html>Not Found</html>', { status: 404, headers });
  };
}
test('SPA uses the default contract with static identity limitation', async () => {
  const result = await checkWebRelease('https://web.test', 'release-v2', spaFixture());
  assert.equal(result.profile, 'spa'); assert.equal(result.flightBytes, 0); assert.match(result.staticIdentity, /not observed/);
});
test('old releases and unsupported profiles cannot satisfy the deployment gate', async () => {
  await assert.rejects(checkWebRelease('https://web.test', 'release-v3', spaFixture()), /WEB_VERSION_NOT_ACTIVE/);
  await assert.rejects(checkWebRelease('https://web.test', undefined, spaFixture()), /EXPECTED_WEB_VERSION_REQUIRED/);
  await assert.rejects(checkWebRelease('https://web.test', 'release-v2', spaFixture('other')), /WEB_PROFILE_NOT_ACTIVE/);
  await assert.rejects(checkWebRelease('https://web.test', 'release-v2', spaFixture(), 'other'), /EXPECTED_WEB_PROFILE_REQUIRED/);
});
test('oversized health responses fail the gate', async () => {
  await assert.rejects(checkWebRelease('https://web.test', 'release-v2', spaFixture('spa', {
    '/__health/web': () => new Response('x'.repeat(4097), { headers: { 'Cache-Control': 'no-store' } }),
  })), /WEB_RELEASE_BODY_LIMIT/);
});
test('SPA HTML fallback, public cache and missing MIME cannot masquerade as JS or Flight rejection', async () => {
  for (const change of [
    { '/assets/entry-abcdefgh.js': () => new Response('<html>fallback</html>', { headers: { 'Content-Type': 'text/html' } }) },
    { '/assets/entry-abcdefgh.js': () => new Response('export default 1', { headers: { 'Content-Type': 'application/javascript' } }) },
    { '/login.rsc': () => new Response('<html>fallback</html>') },
    { '/login.rsc': () => new Response('0:{}', { status: 404, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/x-component' } }) },
  ]) await assert.rejects(checkWebRelease('https://web.test', 'release-v2', spaFixture('spa', change), 'spa'), /WEB_SPA_/);
});

test('an empty 404 body is valid for an obsolete transport URL', async () => {
  const result = await checkWebRelease('https://web.test', 'release-v2', spaFixture('spa', {
    '/login.rsc': () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } }),
  }));
  assert.equal(result.profile, 'spa');
});
