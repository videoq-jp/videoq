import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRendererServer } from './rsc-node-server.mjs';
import api from './fixtures/rsc-api.mjs';

let server;
let origin;
let mutations = 0;
const publicOrigin = 'https://pricing.example.test';
before(async () => {
  server = await createRendererServer({ apiOrigin: 'https://api.example.test', publicOrigin, release: 'pricing-test', environment: 'test',
    fetchApi(request) {
      if (request.method === 'POST') mutations++;
      return api.fetch(request);
    },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
const post = (path, { cookie = 'member', origin: suppliedOrigin = publicOrigin, body = 'lookupKey=basic_monthly&interval=year', type = 'application/x-www-form-urlencoded' } = {}) => fetch(origin + path, {
  method: 'POST', redirect: 'manual', headers: { Origin: suppliedOrigin, Cookie: `better-auth.session_token=${cookie}`, 'Content-Type': type }, body,
});

test('Node pricing uses live catalog, private caching and HTML-only bootstrap', async () => {
  const response = await fetch(origin + '/en/pricing?interval=year');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const html = await response.text();
  assert.match(html, /USD\s*123\.40/);
  assert.match(html, /data-pricing-interval/);
  assert.match(html, /id="pricing-year"[^>]*checked/);
  assert.match(html, /data-pricing-period="month"/);
  assert.match(html, /data-pricing-period="year"/);
  assert.doesNotMatch(html, /entry\.browser|__videoqRecover|<form method="post"/);
  assert.equal([...html.matchAll(/<script\b[^>]*\bsrc=/gi)].length, 1);
  const head = await fetch(origin + '/en/pricing', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('Node billing forms honor the configured public TLS origin behind a proxy', async () => {
  const blocked = await post('/en/pricing/checkout', { origin });
  assert.equal(blocked.status, 403);
  assert.equal(mutations, 0);
  const accepted = await post('/en/pricing/checkout');
  assert.equal(accepted.status, 303);
  assert.equal(accepted.headers.get('location'), 'https://checkout.stripe.com/c/pay/test-fixture');
  const portal = await post('/en/pricing/portal', { cookie: 'subscriber' });
  assert.equal(portal.status, 303);
  assert.equal(portal.headers.get('location'), 'https://billing.stripe.com/p/session/test-fixture');
  assert.equal(mutations, 2);
});

test('invalid, oversized and expired billing requests cannot create a checkout', async () => {
  const start = mutations;
  assert.equal((await post('/pricing/checkout', { body: 'lookupKey=free' })).status, 400);
  assert.equal((await post('/pricing/checkout', { body: 'lookupKey=basic_monthly&lookupKey=pro_monthly' })).status, 400);
  assert.equal((await post('/pricing/checkout', { body: 'x'.repeat(8193) })).status, 413);
  assert.equal((await post('/pricing/checkout', { type: 'text/plain' })).status, 415);
  const expired = await post('/en/pricing/checkout', { cookie: 'expired' });
  assert.equal(expired.status, 303);
  assert.match(expired.headers.get('location'), /^\/en\/login\?next=/);
  assert.equal(mutations, start);
});

test('the pricing HTML asset alias redirects to the live page', async () => {
  const response = await fetch(origin + '/en/pricing.html?interval=year', { redirect: 'manual' });
  assert.equal(response.status, 308);
  assert.equal(response.headers.get('location'), '/en/pricing?interval=year');
});


test('pricing preserves API permission denials without exposing private errors', async () => {
  const response = await fetch(origin + '/en/pricing', { headers: { Cookie: 'better-auth.session_token=denied' } });
  assert.equal(response.status, 403);
  const html = await response.text();
  assert.match(html, /Pricing or account information is unavailable/);
  assert.doesNotMatch(html, /<form method="post"|private authorization error/);
  const mutation = await post('/en/pricing/checkout', { cookie: 'denied' });
  assert.equal(mutation.status, 403);
});

test('pricing masthead renders session and admin navigation on the server', async () => {
  for (const role of ['anonymous', 'member', 'admin']) {
    const response = await fetch(origin + '/en/pricing', { headers: role === 'anonymous' ? {} : { Cookie: `better-auth.session_token=${role}` } });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const masthead = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
    if (role === 'anonymous') {
      assert.doesNotMatch(masthead, /data-public-logout=|href="\/en\/videos"|href="\/en\/admin"/);
      assert.match(masthead, /href="\/en\/login"/);
    } else {
      assert.match(masthead, /data-public-logout="\/en\/login"/);
      assert.match(masthead, /href="\/en\/videos"/);
      assert.match(masthead, /href="\/en\/settings"/);
      assert.doesNotMatch(masthead, /href="\/en\/signup"/);
      assert.equal(masthead.includes('href="/en/admin"'), role === 'admin');
    }
    assert.doesNotMatch(html, /must-not-be-serialized/);
  }
});

test('pricing locale links preserve all original query parameters without browser code', async () => {
  const response = await fetch(origin + '/en/pricing?interval=year&source=referral&billing=cancel');
  assert.equal(response.status, 200);
  const html = await response.text();
  const masthead = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  assert.match(masthead, /href="\/pricing\?interval=year&amp;source=referral&amp;billing=cancel"/);
  const fallback = masthead.match(/<noscript>[\s\S]*?<\/noscript>/)?.[0] ?? '';
  assert.match(fallback, /href="\/pricing\?interval=year&amp;source=referral&amp;billing=cancel"/);
});
