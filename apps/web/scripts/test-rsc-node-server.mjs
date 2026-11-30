import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { once } from 'node:events';
import { createRendererServer } from './rsc-node-server.mjs';
import { fixtureProcedure, fixtureProfile } from './performance-fixtures.mjs';

let server;
let origin;
const apiRequests = [];
let cancellationStarted;
let cancellationObserved;
before(async () => {
  server = await createRendererServer({ apiOrigin: 'https://api.example.test', release: 'protocol-test', environment: 'test',
    cspStorageOrigins: 'https://storage.example.test:9443',
    fetchApi: async (request) => {
      assert.equal(new URL(request.url).origin, 'https://api.example.test');
      const url = new URL(request.url);
      const cookie = request.headers.get('Cookie') ?? '';
      apiRequests.push({ cookie, locale: request.headers.get('Accept-Language'), path: url.pathname });
      if (cookie === 'session=cancel') return new Promise((resolve) => {
        request.signal.addEventListener('abort', () => { cancellationObserved(); resolve(Response.json(null)); }, { once: true });
        cancellationStarted();
      });
      if (cookie === 'session=unavailable') return new Response('private upstream failure', { status: 500 });
      if (url.pathname === '/api/auth/get-session') return Response.json(!cookie ? null : {
        user: { id: cookie, email: 'must-not-be-serialized@example.test' },
        session: { expiresAt: cookie === 'session=expired' ? '2000-01-01T00:00:00Z' : '2099-01-01T00:00:00Z' },
      });
      const names = url.pathname.slice('/api/trpc/'.length).split(',');
      const inputs = JSON.parse(url.searchParams.get('input') ?? '{}');
      return Response.json(names.map((name, index) => {
        if (name === 'account.me') return { result: { data: { ...fixtureProfile, is_admin: cookie === 'session=admin' } } };
        if (name === 'courses.shared' && inputs[index]?.slug === 'revoked') return {
          error: { message: 'private share error', code: -32004, data: { code: 'NOT_FOUND', httpStatus: 404, path: name } },
        };
        return { result: { data: fixtureProcedure(name, inputs[index] ?? {}) } };
      }));
    } });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { if (server) { server.closeAllConnections(); await new Promise((done) => server.close(done)); } });

test('disconnecting a Node HTTP client cancels its server API request', { timeout: 5000 }, async () => {
  const started = new Promise((resolve) => { cancellationStarted = resolve; });
  const observed = new Promise((resolve) => { cancellationObserved = resolve; });
  const controller = new AbortController();
  const pending = fetch(origin + '/videos', { signal: controller.signal, headers: { Cookie: 'session=cancel' } });
  try {
    await started;
    const rejected = assert.rejects(pending);
    controller.abort();
    await Promise.all([rejected, observed]);
  } finally { controller.abort(); }
});

test('renders nonce-protected localized HTML and private Flight payloads', async () => {
  for (const [path, lang] of [['/login', 'ja'], ['/en/login', 'en']]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('x-videoq-release'), 'protocol-test');
    const csp = response.headers.get('content-security-policy');
    assert.match(csp, /connect-src[^;]*https:\/\/storage.example.test:9443/);
    const nonce = csp.match(/'nonce-([^']+)'/)[1];
    const html = await response.text();
    assert.match(html, new RegExp(`<html lang="${lang}"`));
    const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)];
    assert.ok(scripts.length > 0);
    for (const [, attributes] of scripts) assert.ok(attributes.includes(`nonce="${nonce}"`));
    const flight = await fetch(origin + path + '.rsc');
    assert.equal(flight.status, 200);
    assert.match(flight.headers.get('content-type'), /^text\/x-component/);
    assert.equal(flight.headers.get('cache-control'), 'private, no-store');
    assert.ok((await flight.text()).length > 0);
  }
});

test('parallel authenticated admin requests retain their own identity, permissions and language', async () => {
  const cases = [['/admin', 'session=admin', 200, 'ja'], ['/en/admin', 'session=member', 403, 'en']];
  const results = await Promise.all(cases.map(async ([path, cookie, status, locale]) => {
    const response = await fetch(origin + path, { headers: { Cookie: cookie } });
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const html = await response.text();
    assert.match(html, new RegExp(`<html lang="${locale}"`));
    assert.doesNotMatch(html, /must-not-be-serialized/);
    return { cookie, locale };
  }));
  for (const { cookie, locale } of results) {
    const requests = apiRequests.filter((entry) => entry.cookie === cookie);
    assert.equal(requests.length, 2);
    assert.ok(requests.every((entry) => entry.locale === locale));
  }
});

test('expired sessions redirect and unavailable authentication fails closed', async () => {
  const expired = await fetch(origin + '/en/videos', { headers: { Cookie: 'session=expired' }, redirect: 'manual' });
  assert.equal(expired.status, 302);
  assert.match(expired.headers.get('location'), /^\/en\/login\?next=/);
  const failed = await fetch(origin + '/videos', { headers: { Cookie: 'session=unavailable' } });
  assert.equal(failed.status, 503);
  assert.equal(failed.headers.get('cache-control'), 'private, no-store');
  assert.doesNotMatch(await failed.text(), /private upstream failure/);
});

test('revoked public shares retain API not-found status without leaking error detail', async () => {
  for (const path of ['/share/revoked', '/share/revoked.rsc']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.doesNotMatch(await response.text(), /private share error/);
  }
});

test('public documents do not require authentication or renderer API requests', async () => {
  const before = apiRequests.length;
  const response = await fetch(origin + '/', { headers: { Cookie: 'session=unavailable' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  await response.body.cancel();
  assert.equal(apiRequests.length, before);
});

test('a presented session selects the private root without making anonymous roots private', async () => {
  const response = await fetch(origin + '/', { headers: { Cookie: 'better-auth.session_token=member' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const html = await response.text();
  assert.match(html, /<h1[^>]*>計測ユーザーさん<\/h1>/);
  assert.match(html, /<title>ホーム \| VideoQ<\/title>/);
  assert.ok(html.includes('計測用の講義動画'));
  assert.doesNotMatch(html, /performance@example\.test|must-not-be-serialized|\/assets\/LegacyApp-/);
  for (const path of ['/_.rsc', '/en/_.rsc']) {
    const flight = await fetch(origin + path, { headers: { Cookie: 'better-auth.session_token=member' } });
    assert.equal(flight.status, 200, path);
    assert.match(flight.headers.get('content-type'), /^text\/x-component/);
    await flight.body.cancel();
  }
});

test('directory Flight redirects preserve the document return URL for expired sessions', async () => {
  const response = await fetch(origin + '/en/videos/_.rsc?tab=all', { redirect: 'manual', headers: { Cookie: 'session=expired' } });
  assert.equal(response.status, 202, 'Flight carries redirects in its payload');
  assert.match(response.headers.get('content-type'), /^text\/x-component/);
  const payload = await response.text();
  assert.match(payload, /"type":"redirect"/);
  assert.ok(payload.includes(JSON.stringify('/en/login?next=%2Fen%2Fvideos%3Ftab%3Dall')));
});

test('stale route manifests require document reload and current manifests remain usable', async () => {
  const flight = await fetch(origin + '/login.rsc');
  const payload = await flight.text();
  const version = payload.match(/"clientVersion":"([^"]+)"/)?.[1];
  assert.ok(version, 'Flight includes the framework client build version');
  const stale = await fetch(origin + '/login.manifest?version=previous-release');
  assert.equal(stale.status, 204);
  assert.equal(stale.headers.get('X-Remix-Reload-Document'), 'true');
  assert.equal(stale.headers.get('cache-control'), 'private, no-store');
  const current = await fetch(origin + '/login.manifest?version=' + encodeURIComponent(version));
  assert.equal(current.status, 200);
  assert.match(current.headers.get('content-type'), /^text\/x-component/);
  assert.ok((await current.text()).length);
});

test('redirects unauthenticated private routes and preserves locale and return URL', async () => {
  const response = await fetch(origin + '/en/videos?q=fixture', { redirect: 'manual' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/en/login?next=%2Fen%2Fvideos%3Fq%3Dfixture');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
});

test('HEAD has the same HTML metadata without a response body', async () => {
  const response = await fetch(origin + '/login', { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.equal(await response.text(), '');
});

test('keeps source maps, missing chunks and API routes out of the HTML fallback', async () => {
  for (const path of ['/assets/missing.js', '/assets/private.js.map', '/api', '/api/auth/get-session', '/.well-known']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 404, path);
    assert.doesNotMatch(await response.text(), /<html/);
  }
});

test('rejects mutation requests without executing the renderer', async () => {
  const response = await fetch(origin + '/login', { method: 'POST', body: 'fixture' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET, HEAD');
});
