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

function spaFixture(profile = 'bridge-spa', change = {}) {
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
for (const profile of ['spa', 'bridge-spa', 'recovery-spa']) test(`${profile} uses an explicit SPA contract with static identity limitation`, async () => {
  const result = await checkWebRelease('https://web.test', 'release-v2', spaFixture(profile), profile);
  assert.equal(result.profile, profile); assert.equal(result.flightBytes, 0); assert.match(result.staticIdentity, /not observed/);
});
test('SPA cannot satisfy RSC checks and roles or old releases cannot be interchanged', async () => {
  await assert.rejects(checkWebRelease('https://web.test', 'release-v2', spaFixture()), /WEB_PROFILE_NOT_ACTIVE/);
  await assert.rejects(checkWebRelease('https://web.test', 'release-v2', fixture(), 'bridge-spa'), /WEB_PROFILE_NOT_ACTIVE/);
  await assert.rejects(checkWebRelease('https://web.test', 'release-v2', spaFixture(), 'recovery-spa'), /WEB_PROFILE_NOT_ACTIVE/);
  await assert.rejects(checkWebRelease('https://web.test', 'release-v3', spaFixture(), 'bridge-spa'), /WEB_VERSION_NOT_ACTIVE/);
  await assert.rejects(checkWebRelease('https://web.test', 'release-v2', spaFixture(), 'other'), /EXPECTED_WEB_PROFILE_REQUIRED/);
});
test('SPA HTML fallback, public cache and missing MIME cannot masquerade as JS or Flight rejection', async () => {
  for (const change of [
    { '/assets/entry-abcdefgh.js': () => new Response('<html>fallback</html>', { headers: { 'Content-Type': 'text/html' } }) },
    { '/assets/entry-abcdefgh.js': () => new Response('export default 1', { headers: { 'Content-Type': 'application/javascript' } }) },
    { '/login.rsc': () => new Response('<html>fallback</html>') },
    { '/login.rsc': () => new Response('0:{}', { status: 404, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/x-component' } }) },
  ]) await assert.rejects(checkWebRelease('https://web.test', 'release-v2', spaFixture('bridge-spa', change), 'bridge-spa'), /WEB_SPA_/);
});
