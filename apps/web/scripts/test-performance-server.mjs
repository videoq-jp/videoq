import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createPerformanceServer } from './performance-server.mjs';

test('local fixture serves batched APIs, fails unknown APIs and records complete streams', async () => {
  const server = createPerformanceServer({ authenticated: true, eventDelayMs: 1 });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const session = await (await fetch(`${base}/api/auth/get-session`)).json();
    assert.equal(session.user.id, 'performance-user');
    const batch = await (await fetch(`${base}/api/trpc/account.me,videos.list?batch=1&input=${encodeURIComponent(JSON.stringify({ 0: {}, 1: { q: 'does not exist' } }))}`)).json();
    assert.equal(batch[0].result.data.id, session.user.id);
    assert.equal(batch[1].result.data.meta.total, 0);
    assert.equal((await fetch(`${base}/api/trpc/unknown?batch=1`)).status, 501);
    assert.equal((await fetch(`${base}/api/unknown`)).status, 501);
    const stream = await fetch(`${base}/api/chat/messages/stream`, { method: 'POST', body: JSON.stringify({ conversation_id: '10000000-0000-4000-8000-000000000001' }) });
    const events = (await stream.text()).trim().split('\n\n').map(line => JSON.parse(line.slice(6)));
    assert.equal(events.at(-1).type, 'done');
    assert.ok(events.some(event => event.type === 'citation'));
    const requests = await (await fetch(`${base}/__fixture/requests`)).json();
    assert.ok(requests.requests.some(row => row.path.includes('/stream') && row.status === 200 && row.aborted === false));
    assert.ok(requests.requests.every(row => Number.isFinite(row.elapsedMs) && Number.isFinite(row.processCpuMicroseconds)));
    const media = await fetch(`${base}/__fixture/media.webm`, { headers: { Range: 'bytes=0-15' } });
    assert.equal(media.status, 206);
    assert.equal((await media.arrayBuffer()).byteLength, 16);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('anonymous fixture never supplies an authenticated session', async () => {
  const server = createPerformanceServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    assert.equal(await (await fetch(`http://127.0.0.1:${server.address().port}/api/auth/get-session`)).json(), null);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('native HTML measurement uses the renderer response with the same gzip accounting', async () => {
  const server = createPerformanceServer({ renderHtml: async url => {
    assert.equal(url.searchParams.get('interval'), 'year');
    return new Response('<h1>Live fixture pricing</h1>', { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' } });
  } });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const response = await fetch(base + '/pricing?interval=year', { headers: { 'Accept-Encoding': 'gzip' } });
    assert.equal(response.headers.get('content-encoding'), 'gzip');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(await response.text(), '<h1>Live fixture pricing</h1>');
    const rows = (await (await fetch(base + '/__fixture/requests')).json()).requests;
    assert.ok(rows.some(row => row.path === '/pricing' && row.status === 200 && row.encodedResponseBodyBytes > 0));
  } finally { server.closeAllConnections(); await new Promise(done => server.close(done)); }
});
