import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { createTestHarness } from 'wrangler';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

let harness;
let origin;
before(async () => {
  harness = createTestHarness({ root: resolve(import.meta.dirname, '..'), workers: [
    { configPath: 'scripts/fixtures/rsc-web.wrangler.jsonc' },
    { configPath: 'scripts/fixtures/rsc-api.wrangler.jsonc' },
  ] });
  origin = (await harness.listen()).url.href;
});
after(async () => { await harness?.close(); });

test('production routing admits dotted opaque tokens through private renderer GET and HEAD', async () => {
  const production = createTestHarness({ root: resolve(import.meta.dirname, '..'), workers: [
    { configPath: 'wrangler.jsonc', env: 'production', bindingOverrides: { API: 'videoq-rsc-test-api' } },
    { configPath: 'scripts/fixtures/rsc-api.wrangler.jsonc' },
  ] });
  try {
    await production.listen();
    for (const prefix of ['', '/en']) for (const resource of ['share', 'course-invitations']) {
      for (const member of [false, true]) for (const method of ['GET', 'HEAD']) {
        const path = `${prefix}/${resource}/token.with.dot`;
        const response = await production.fetch(path, { method, redirect: 'manual', headers: member ? { Cookie: 'better-auth.session_token=member' } : {} });
        const label = `${method} ${path} member=${member}`;
        // Both are public token-entry routes; invitation authentication remains
        // owned by the existing flow, not a new server-side login requirement.
        assert.equal(response.status, 200, label);
        assert.equal(response.headers.get('cache-control'), 'private, no-store', label);
        const body = await response.text();
        if (method === 'HEAD') assert.equal(body, '', label);
        {
          assert.match(response.headers.get('content-security-policy'), /'nonce-[^']+'/, label);
          if (method === 'GET') {
            assert.match(body, /nonce="[^"]+"/, label);
            if (resource === 'share') assert.match(body, /data-course-viewer/, label);
          }
        }
        assert.doesNotMatch(body, /private API error/, label);
      }
    }
  } finally { await production.close(); }
});

async function untilLog(marker) {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    if (harness.getLogs().some((entry) => JSON.stringify(entry).includes(marker))) return;
    await new Promise((done) => setTimeout(done, 20));
  }
  assert.fail(`Missing cancellation event: ${marker}`);
}

test('an explicitly aborted Request stops the real renderer API wait', { timeout: 5000 }, async () => {
  harness.clearLogs();
  let body;
  const stream = new ReadableStream({ start(controller) { body = controller; controller.enqueue(new TextEncoder().encode('start')); } });
  const pending = fetch(new URL('/__fixture/abort-request', origin), { method: 'POST', body: stream, duplex: 'half',
    headers: { Cookie: 'better-auth.session_token=cancel' }, signal: AbortSignal.timeout(4000) });
  await untilLog('fixture_api_waiting');
  body.enqueue(new TextEncoder().encode('abort')); body.close();
  const response = await pending;
  assert.equal(response.status, 503);
  await response.body.cancel();
});

test('local HTTP/1 disconnect before headers reaches the API signal', {
  timeout: 10000,
  todo: 'Pinned workerd HTTP/1 ingress does not signal pre-header disconnects; reproduced without RSC. Explicit Request cancellation is tested separately.',
}, async () => {
  harness.clearLogs();
  const controller = new AbortController();
  const pending = fetch(new URL('/videos', origin), { signal: controller.signal, headers: { Cookie: 'better-auth.session_token=cancel' } });
  try {
    await untilLog('fixture_api_waiting');
    const rejected = assert.rejects(pending);
    controller.abort();
    await rejected;
    await untilLog('fixture_api_cancelled');
  } finally { controller.abort(); }
});

test('workerd health identifies the release without requiring an API session', async () => {
  const response = await harness.fetch('/__health/web');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.ok(response.headers.get('X-Request-Id'));
  const body = await response.json();
  assert.equal(body.status, 'ok');
  assert.equal(typeof body.release, 'string');
});

test('workerd returns isolated server rows for infinite scrolling and a recoverable list error', async () => {
  const base = '10000000-0000-4000-8000-000000000001';
  const path = `/en/videos/_page.rsc?page=2&_append=${base}&_routes=video-library-page-en`;
  const response = await harness.fetch(path, { headers: { Cookie: 'better-auth.session_token=member; videoq.fixture.library=multi' } });
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const payload = JSON.parse(body.split('\n').find(line => line.startsWith('0:')).slice(2));
  const append = payload.loaderData['video-library-page-en'].append;
  assert.deepEqual({ ok: append.ok, subject: append.subject, page: append.page, hasNext: append.hasNext }, { ok: true, subject: 'member', page: 2, hasNext: true });
  assert.match(body, /計測用の講義動画 25/); assert.match(body, /計測用の講義動画 48/);
  assert.ok(payload.matches.every(match => !['video-library-en', '../../application-route'].includes(match.id)));
  const unavailable = await harness.fetch(path, { headers: { Cookie: 'better-auth.session_token=library-unavailable' } });
  const failed = await unavailable.text();
  assert.equal(unavailable.status, 200);
  assert.match(failed, /"ok":false/);
  assert.doesNotMatch(failed, /private upstream list failure/);
});

test('workerd keeps the original library controls and inline error on a list outage', async () => {
  for (const path of ['/videos', '/en/videos']) {
    const response = await harness.fetch(path + '?q=lecture&status=completed', { headers: { Cookie: 'better-auth.session_token=library-unavailable' } });
    const body = await response.text();
    assert.equal(response.status, 503);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.match(body, /role="alert"/);
    assert.match(body, /name="q"[^>]*value="lecture"/);
    assert.match(body, /data-library-status="completed"/);
    assert.match(body, /data-library-action="upload"/);
    assert.equal((body.match(/<main[ >]/g) ?? []).length, 1);
    assert.doesNotMatch(body, /private upstream list failure/);
    const flight = await harness.fetch(path + '.rsc?q=lecture&status=completed', { headers: { Cookie: 'better-auth.session_token=library-unavailable' } });
    const payload = await flight.text();
    assert.equal(flight.status, 503);
    assert.match(flight.headers.get('content-type'), /^text\/x-component/);
    const root = JSON.parse(payload.split('\n').find(line => line.startsWith('0:')).slice(2));
    assert.ok(root.loaderData[path.startsWith('/en/') ? 'video-library-en' : 'video-library-ja'].title);
    assert.match(payload, /lecture/);
    assert.doesNotMatch(payload, /private upstream list failure/);
  }
});

test('workerd serves private HTML and Flight through a local API Service Binding', async () => {
  const cases = [
    ['/', 'member', 200, 'ja'], ['/en/', 'member', 200, 'en'],
    ['/_.rsc', 'member', 200, null], ['/en/_.rsc', 'member', 200, null],
    ['/share/revoked/_.rsc', null, 404, null],
    ['/admin', 'admin', 200, 'ja'], ['/en/admin', 'member', 403, 'en'],
    ['/videos', 'expired', 302, null], ['/videos', 'unavailable', 503, null],
    ['/share/revoked', null, 404, 'ja'], ['/share/revoked.rsc', null, 404, null],
  ];
  await Promise.all(cases.map(async ([path, member, status, locale]) => {
    const response = await harness.fetch(path, { redirect: 'manual', headers: member ? { Cookie: `better-auth.session_token=${member}` } : {} });
    assert.equal(response.status, status, path);
    assert.equal(response.headers.get('cache-control'), 'private, no-store', path);
    const body = await response.text();
    if (locale) assert.match(body, new RegExp(`<html lang="${locale}"`));
    if (path === '/' || path === '/en/') {
      assert.match(body, /<h1[^>]*>計測ユーザー(?:さん)?<\/h1>/, 'private home must render account content');
      assert.doesNotMatch(body, /performance@example\.test|\/assets\/LegacyApp-/);
    }
    if (path.endsWith('.rsc')) assert.match(response.headers.get('content-type'), /^text\/x-component/);
    assert.doesNotMatch(body, /private API error/);
  }));
});

test('workerd HTML scripts use its CSP nonce and public documents stay static', async () => {
  const response = await harness.fetch('/en/login');
  assert.equal(response.status, 200);
  const nonce = response.headers.get('content-security-policy').match(/'nonce-([^']+)'/)[1];
  const html = await response.text();
  const start = html.indexOf('const __videoqRecover=');
  const end = html.indexOf(';import(', start);
  assert.ok(start >= 0 && end > start);
  const recover = runInNewContext(html.slice(start, end) + ';__videoqRecover', { window: { addEventListener() {} } });
  assert.equal(typeof recover, 'function', 'the bundled bootstrap must not depend on server-only helper functions');
  const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)];
  assert.ok(scripts.length);
  for (const [, attributes] of scripts) assert.ok(attributes.includes(`nonce="${nonce}"`));
  const publicPage = await harness.fetch('/');
  assert.equal(publicPage.status, 200);
  assert.ok(!publicPage.headers.get('content-security-policy').includes('nonce-'));
  await publicPage.body.cancel();
});

test('pricing renders live localized catalog HTML without application bootstrap', async () => {
  const pages = await Promise.all([
    fetch(new URL('/en/pricing?interval=month', origin)),
    fetch(new URL('/pricing?interval=year', origin)),
    fetch(new URL('/en/pricing', origin), { headers: { Cookie: 'better-auth.session_token=subscriber' } }),
  ]);
  const html = await Promise.all(pages.map(response => { assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store'); return response.text(); }));
  assert.match(html[0], /USD\s*12\.34/);
  assert.match(html[1], /16,200/);
  assert.match(html[0], /<html lang="en"/);
  assert.match(html[1], /<html lang="ja"/);
  assert.doesNotMatch(html[0], /<form method="post"/);
  assert.match(html[0], /signup\?next=/);
  assert.match(html[2], /action="\/en\/pricing\/portal"/);
  assert.doesNotMatch(html[2], /action="\/en\/pricing\/checkout"/);
  for (const page of html) {
    assert.doesNotMatch(page, /entry\.browser|__videoqRecover|must-not-be-serialized|performance@example/);
    assert.equal([...page.matchAll(/<script\b[^>]*\bsrc=/gi)].length, 1);
  }
});

test('pricing forms reject cross-origin requests and preserve API billing operations', async () => {
  const endpoint = new URL('/en/pricing/checkout', origin);
  const send = (path, headers, body = 'lookupKey=basic_monthly&interval=month') => fetch(new URL(path, origin), {
    method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body,
  });
  assert.equal((await send(endpoint, { Origin: 'https://untrusted.example', Cookie: 'better-auth.session_token=member' })).status, 403);
  assert.equal((await send(endpoint, {})).status, 403);
  const anonymous = await send(endpoint, { Origin: new URL(origin).origin });
  assert.equal(anonymous.status, 303);
  assert.match(anonymous.headers.get('location'), /^\/en\/login\?next=/);
  const invalid = await send(endpoint, { Origin: new URL(origin).origin, Cookie: 'better-auth.session_token=member' }, 'lookupKey=free');
  assert.equal(invalid.status, 400);
  const checkout = await send(endpoint, { Origin: new URL(origin).origin, Cookie: 'better-auth.session_token=member' });
  assert.equal(checkout.status, 303);
  assert.equal(checkout.headers.get('location'), 'https://checkout.stripe.com/c/pay/test-fixture');
  const portal = await send('/en/pricing/portal', { Origin: new URL(origin).origin, Cookie: 'better-auth.session_token=subscriber' });
  assert.equal(portal.status, 303);
  assert.equal(portal.headers.get('location'), 'https://billing.stripe.com/p/session/test-fixture');
  assert.equal(portal.headers.get('cache-control'), 'private, no-store');
});

test('pricing fails closed when account or catalog lookup is unavailable', async () => {
  const response = await fetch(new URL('/en/pricing', origin), { headers: { Cookie: 'better-auth.session_token=unavailable' } });
  assert.equal(response.status, 503);
  const html = await response.text();
  assert.match(html, /Pricing or account information is unavailable/);
  assert.doesNotMatch(html, /<form method="post"|private upstream failure/);
});


test('the delayed-flight fixture holds a complete real renderer response until release', { timeout: 5000 }, async () => {
  const control = '/__fixture/held-flight?case=node-complete';
  let delivered = false;
  const pending = fetch(new URL('/en/_.rsc', origin), { headers: { Cookie: 'better-auth.session_token=member', 'X-VideoQ-Fixture-Hold': 'node-complete' } }).then(response => { delivered = true; return response; });
  try {
    const deadline = Date.now() + 3000;
    let record;
    do {
      record = await (await harness.fetch(control)).json();
      if (record?.phase === 'ready') break;
      await new Promise(resolve => setTimeout(resolve, 20));
    } while (Date.now() < deadline);
    assert.equal(record?.phase, 'ready');
    assert.equal(record.status, 200);
    assert.ok(record.bytes > 1000);
    assert.equal(delivered, false, 'The complete response must not arrive before release');
  } finally { await harness.fetch(control, { method: 'POST' }); }
  const response = await pending;
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.match(body, /"type":"render"/);
  assert.match(body, /計測ユーザー/);
  assert.match(body, /計測用の講義動画/);
  assert.equal((await (await harness.fetch(control)).json()).phase, 'released');
});

test('workerd personalizes public mastheads without changing or caching the static body', async () => {
  for (const path of ['/guides', '/en/terms', '/en/privacy.html']) {
    const anonymous = await harness.fetch(path);
    assert.equal(anonymous.status, 200);
    const original = await anonymous.text();
    const personalized = await harness.fetch(path, { headers: { Cookie: 'better-auth.session_token=admin' } });
    assert.equal(personalized.status, 200);
    assert.equal(personalized.headers.get('cache-control'), 'private, no-store');
    const html = await personalized.text();
    assert.match(html, /data-public-logout=/);
    assert.match(html, /href="\/(en\/)?admin"/);
    assert.equal(html.match(/<main\b[\s\S]*?<\/main>/)?.[0], original.match(/<main\b[\s\S]*?<\/main>/)?.[0]);
    const later = await harness.fetch(path);
    assert.equal(await later.text(), original);
  }
});

test('workerd renders original course states and isolated prepared pagination', async () => {
  for (const base of ['/videos/courses', '/en/videos/courses']) {
    const response = await harness.fetch(base, { headers: { Cookie: 'better-auth.session_token=member' } });
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /計測用の講座/);
    assert.doesNotMatch(html, /\/assets\/LegacyApp-/);
    assert.equal((html.match(/<main[ >]/g) ?? []).length, 1);
    const empty = await harness.fetch(base, { headers: { Cookie: 'better-auth.session_token=member; videoq.fixture.courses=empty' } });
    assert.equal(empty.status, 200); assert.match(await empty.text(), /data-slot="utility-link"/);
    const failed = await harness.fetch(base, { headers: { Cookie: 'better-auth.session_token=course-unavailable' } });
    const error = await failed.text();
    assert.equal(failed.status, 503); assert.match(error, /role="alert"/); assert.doesNotMatch(error, /private course diagnostic/);
    const token = '10000000-0000-4000-8000-000000000001';
    const flight = await harness.fetch(`${base}/_page.rsc?page=2&_append=${token}&_routes=${base.startsWith('/en/') ? 'course-page-en' : 'course-page-ja'}`, { headers: { Cookie: 'better-auth.session_token=member; videoq.fixture.courses=multi' } });
    const body = await flight.text();
    assert.equal(flight.status, 200); assert.match(flight.headers.get('cache-control'), /no-store/);
    const root = JSON.parse(body.split('\n').find(line => line.startsWith('0:')).slice(2));
    const append = root.loaderData[base.startsWith('/en/') ? 'course-page-en' : 'course-page-ja'].append;
    assert.deepEqual(append.owned.map(row => row.id), [25, 26, 27, 28, 29, 30]); assert.equal(append.joined.length, 18);
    assert.equal(append.subject, 'member'); assert.equal(append.hasNext, true);
    assert.ok(root.matches.every(match => !['course-list-en', 'course-list-ja', '../../application-route'].includes(match.id)));
    assert.doesNotMatch(body, /"transcript":|"share_slug":/);
  }
});

test('workerd isolates selected course media and preserves admission and failure statuses', async () => {
  const view = '10000000-0000-4000-8000-000000000001', token = '20000000-0000-4000-8000-000000000002';
  for (const [base, routeId] of [['/videos/courses/42', 'course-selection-ja'], ['/en/videos/courses/42', 'course-selection-en']]) {
    const url = `${base}/_selection.rsc?_view=${view}&_request=${token}&_video=7&_routes=${routeId}`;
    const response = await harness.fetch(url, { headers: { Cookie: 'better-auth.session_token=member' } });
    const body = await response.text();
    assert.equal(response.status, 200); assert.match(response.headers.get('cache-control'), /private.*no-store/);
    const root = JSON.parse(body.split('\n').find(line => line.startsWith('0:')).slice(2));
    const selected = root.loaderData[routeId].selection;
    assert.equal(selected.ok, true); assert.equal(selected.subject, 'member');
    assert.equal(selected.courseId, 42); assert.equal(selected.videoId, 7); assert.equal(selected.request, token);
    assert.deepEqual(selected.playback, { id: 7, source_type: 'uploaded' });
    assert.ok(root.matches.every(match => !['course-list-ja', 'course-list-en', '../../application-route'].includes(match.id)));
    assert.doesNotMatch(body, /share_slug|"transcript":|"videos":|"account":/);
    const missing = await harness.fetch(url.replace('_video=7', '_video=99'), { headers: { Cookie: 'better-auth.session_token=member' } });
    assert.equal(missing.status, 404); assert.match(await missing.text(), /"ok":false/);
    const failed = await harness.fetch(url, { headers: { Cookie: 'better-auth.session_token=selection-unavailable' } });
    const failedBody = await failed.text(); assert.equal(failed.status, 503); assert.match(failedBody, /"ok":false/); assert.doesNotMatch(failedBody, /private selection diagnostic/);
    const denied = await harness.fetch(url, { headers: { Cookie: 'better-auth.session_token=selection-denied' } });
    const deniedBody = await denied.text(); assert.equal(denied.status, 403); assert.doesNotMatch(deniedBody, /計測用の講義動画|private selection diagnostic/);
    const expired = await harness.fetch(url, { redirect: 'manual', headers: { Cookie: 'better-auth.session_token=expired' } });
    const destination = `${base.startsWith('/en/') ? '/en' : ''}/login?next=${encodeURIComponent(base)}`;
    assert.equal(expired.status, 202, 'Flight redirects are encoded in the component payload');
    const redirectBody = await expired.text(); assert.match(redirectBody, /"type":"redirect"/); assert.ok(redirectBody.includes(JSON.stringify(destination)));
    const documentRedirect = await harness.fetch(url.replace('/_selection.rsc', '/_selection'), { redirect: 'manual', headers: { Cookie: 'better-auth.session_token=expired' } });
    assert.equal(documentRedirect.status, 302); assert.equal(documentRedirect.headers.get('Location'), destination);

  }
});

test('workerd serves anonymous shared selection without private viewer records', async () => {
  const view = '10000000-0000-4000-8000-000000000001', token = '20000000-0000-4000-8000-000000000002';
  for (const [base, routeId] of [['/share/performance', 'shared-course-selection-ja'], ['/en/share/performance', 'shared-course-selection-en']]) {
    const url = `${base}/_selection.rsc?_view=${view}&_request=${token}&_video=7&_routes=${routeId}`;
    const response = await harness.fetch(url);
    const body = await response.text();
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const root = JSON.parse(body.split('\n').find(line => line.startsWith('0:')).slice(2));
    const selection = root.loaderData[routeId].selection;
    assert.equal(selection.ok, true); assert.equal(selection.slug, 'performance');
    assert.equal(selection.courseId, 42); assert.equal(selection.videoId, 7); assert.equal(selection.request, token);
    assert.ok(root.matches.every(match => match.id !== '../../application-route'));
    assert.match(body, /share_slug=performance/);
    assert.doesNotMatch(body, /"transcript":|"videos":|"account":|LegacyApp/);
    const revoked = await harness.fetch(url.replace('/performance/', '/revoked/'));
    assert.equal(revoked.status, 404); assert.match(await revoked.text(), /"ok":false/);
    const missing = await harness.fetch(url.replace('_video=7', '_video=99'));
    assert.equal(missing.status, 404); assert.doesNotMatch(await missing.text(), /計測用の講義動画/);
  }
});

test('workerd isolates shared interaction identity without sending profile or course records', async () => {
  const view = '10000000-0000-4000-8000-000000000001', token = '20000000-0000-4000-8000-000000000002';
  for (const [base, routeId] of [['/share/performance', 'shared-course-access-ja'], ['/en/share/performance', 'shared-course-access-en']]) {
    const url = `${base}/_access.rsc?_view=${view}&_request=${token}&_routes=${routeId}`;
    for (const identity of [null, 'member', 'expired']) {
      const response = await harness.fetch(url, { headers: identity ? { Cookie: `better-auth.session_token=${identity}` } : {} });
      const body = await response.text();
      assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
      const root = JSON.parse(body.split('\n').find(line => line.startsWith('0:')).slice(2));
      const access = root.loaderData[routeId].access;
      assert.deepEqual(Object.keys(access).sort(), ['courseId', 'expiresAt', 'ok', 'request', 'slug', 'subject', 'view']);
      assert.equal(access.subject, identity === 'member' ? 'member' : null); assert.equal(access.courseId, 42);
      assert.equal(access.slug, 'performance'); assert.equal(access.request, token);
      assert.doesNotMatch(body, /performance@example.test|"videos":|"transcript":|計測用の講義動画|LegacyApp/);
    }
    const revoked = await harness.fetch(url.replace('/performance/', '/revoked/'));
    assert.equal(revoked.status, 404); assert.match(await revoked.text(), /"ok":false/);
  }
});

test('workerd renders localized public main Server viewers and sanitizes revoked links', async () => {
  for (const base of ['/share/performance', '/en/share/performance']) for (const suffix of ['', '.rsc']) {
    const response = await harness.fetch(base + suffix), body = await response.text();
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.match(body, /data-course-viewer/); assert.match(body, /計測用の講義動画/); assert.match(body, /share_slug=performance/);
    assert.doesNotMatch(body, /LegacyApp|performance@example.test|"transcript":|"source_url":|"access_role":/);
  }
  for (const base of ['/share/revoked', '/en/share/revoked']) for (const suffix of ['', '.rsc']) {
    const response = await harness.fetch(base + suffix), body = await response.text();
    assert.equal(response.status, 404); assert.doesNotMatch(body, /private share error|計測用の講義動画|data-course-viewer|LegacyApp/);
  }
});
