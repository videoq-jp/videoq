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
    if (path === '/' || path === '/en/') assert.ok(body.includes(locale === 'en' ? 'Loading…' : '読み込み中…'), 'private home must render the application route');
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
