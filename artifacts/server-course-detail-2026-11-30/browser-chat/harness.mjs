import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRendererServer } from '../../../apps/web/scripts/rsc-node-server.mjs';
import { createPerformanceServer } from '../../../apps/web/scripts/performance-server.mjs';
import { createRequestListener } from '@remix-run/node-fetch-server';
import { fixtureStreamEvents } from '../../../apps/web/scripts/performance-fixtures.mjs';
import { appendFile } from 'node:fs/promises';
import baseApi from '../../../apps/web/scripts/fixtures/rsc-api.mjs';
const api = { async fetch(request) {
  const url = new URL(request.url);
  if (url.pathname === '/api/chat/messages/stream' && request.method === 'POST') {
    const input = await request.json();
    await appendFile('/tmp/videoq-history-browser-requests.jsonl', JSON.stringify({ kind: 'stream', input }) + '\n');
    return new Response(fixtureStreamEvents.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } });
  }
  if(url.pathname.startsWith('/api/trpc/')) await appendFile('/tmp/videoq-history-browser-requests.jsonl',JSON.stringify({kind:'trpc',path:url.pathname,input:url.searchParams.get('input')})+'\n');
  return baseApi.fetch(request);
}};
if (!process.env.VIDEOQ_ORIGINAL_DIST) throw new Error('Set VIDEOQ_ORIGINAL_DIST to the original comparison build');
const renderer = await createRendererServer({ apiOrigin: 'https://api.fixture.invalid', release: 'fidelity-fixture', environment: 'test', fetchApi: request => api.fetch(request) });
const spa = createPerformanceServer({ authenticated: true, dist: process.env.VIDEOQ_ORIGINAL_DIST });
const apiHandler = createRequestListener(request => api.fetch(request));
const gateways = [];
for (const [mode, source] of [['rsc', renderer], ['spa', spa]]) {
  const gateway = createServer(async (request, response) => {
    if (request.url.startsWith('/api/')) return apiHandler(request, response);
    if (request.url === '/__fixture/media.webm') {
      const bytes = await readFile(new URL('../../../apps/web/.storybook/fixtures/media/preview.webm', import.meta.url));
      response.writeHead(200, { 'Content-Type': 'video/webm', 'Content-Length': bytes.length, 'Accept-Ranges': 'bytes' }); response.end(bytes); return;
    }
    source.emit('request', request, response);
  });
  await new Promise(resolve => gateway.listen(0, '127.0.0.1', resolve));
  gateways.push(gateway);
  console.log(JSON.stringify({ mode, url: `http://videoq-fidelity.localhost:${gateway.address().port}` }));
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { gateways.forEach(server => server.closeAllConnections()); gateways.forEach(server => server.close()); process.exit(0); });
