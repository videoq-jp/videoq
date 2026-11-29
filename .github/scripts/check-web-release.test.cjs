const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkWebRelease } = require('./check-web-release.cjs');

function fixture(change = {}) {
  return async (request) => {
    assert.equal(request.headers.get('Cookie'), null);
    assert.equal(request.headers.get('Authorization'), null);
    assert.equal(request.redirect, 'error');
    const path = new URL(request.url).pathname;
    if (change[path]) return change[path]();
    if (path === '/__health/web') return Response.json({ status: 'ok', release: 'release-v2' }, { headers: { 'Cache-Control': 'no-store' } });
    const headers = { 'X-VideoQ-Release': 'release-v2', 'Cache-Control': 'private, no-store' };
    if (path === '/login') return new Response('<html><script nonce="fixture-nonce">void 0</script></html>', {
      headers: { ...headers, 'Content-Type': 'text/html', 'Content-Security-Policy': "script-src 'self' 'nonce-fixture-nonce'" },
    });
    return new Response('0:{"type":"render"}', { headers: { ...headers, 'Content-Type': 'text/x-component' } });
  };
}

test('post-deployment check requires the expected release and private HTML/Flight', async () => {
  const value = await checkWebRelease('https://web.example.test', 'release-v2', fixture());
  assert.equal(value.release, 'release-v2');
  assert.ok(value.htmlBytes > 0 && value.flightBytes > 0);
});

test('an older healthy release cannot satisfy the deployment gate', async () => {
  await assert.rejects(checkWebRelease('https://web.example.test', 'release-v3', fixture()), /WEB_VERSION_NOT_ACTIVE/);
  await assert.rejects(checkWebRelease('https://web.example.test', undefined, fixture()), /EXPECTED_WEB_VERSION_REQUIRED/);
});

test('a static fallback cannot be mistaken for a Flight response', async () => {
  await assert.rejects(checkWebRelease('https://web.example.test', 'release-v2', fixture({
    '/login.rsc': () => new Response('<html>fallback</html>', { headers: { 'Content-Type': 'text/html' } }),
  })), /WEB_FLIGHT_NOT_READY/);
});

test('missing script nonce and oversized health responses fail the gate', async () => {
  await assert.rejects(checkWebRelease('https://web.example.test', 'release-v2', fixture({
    '/login': () => new Response('<script>invalid</script>', { headers: {
      'Content-Type': 'text/html', 'X-VideoQ-Release': 'release-v2', 'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "script-src 'self' 'nonce-fixture-nonce'",
    } }),
  })), /WEB_SCRIPT_NONCE_MISMATCH/);
  await assert.rejects(checkWebRelease('https://web.example.test', 'release-v2', fixture({
    '/__health/web': () => new Response('x'.repeat(4097), { headers: { 'Cache-Control': 'no-store' } }),
  })), /WEB_RELEASE_BODY_LIMIT/);
});


test('uppercase script tags cannot bypass nonce verification', async () => {
  await assert.rejects(checkWebRelease('https://web.example.test', 'release-v2', fixture({
    '/login': () => new Response('<script nonce="fixture-nonce">void 0</script><SCRIPT>invalid</SCRIPT>', { headers: {
      'Content-Type': 'text/html', 'X-VideoQ-Release': 'release-v2', 'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "script-src 'self' 'nonce-fixture-nonce'",
    } }),
  })), /WEB_SCRIPT_NONCE_MISMATCH/);
});
