import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRendererServer } from '../../../apps/web/scripts/rsc-node-server.mjs';
import { createPerformanceServer } from '../../../apps/web/scripts/performance-server.mjs';
import { createRequestListener } from '@remix-run/node-fetch-server';
import { fixtureStreamEvents, fixtureAnswer } from '../../../apps/web/scripts/performance-fixtures.mjs';
import { appendFile } from 'node:fs/promises';
import baseApi from '../../../apps/web/scripts/fixtures/rsc-api.mjs';
import builtRenderer from '../../../apps/web/build/rsc/server/index.js';
import { createFlightGate } from '../../server-shared-course-2026-11-30/browser-late-flight/gate.mjs';
import { createIdentityFixture } from '../../server-shared-course-2026-11-30/browser-owner/identity-fixture.mjs';
import { createStreamFixture } from '../../server-shared-course-2026-11-30/browser-stream-owner/stream-fixture.mjs';
import { createQaFixture } from '../../server-shared-course-2026-11-30/browser-qa-write/qa-fixture.mjs';
import { createFlightReplay } from '../../server-shared-course-2026-11-30/browser-late-flight/replay.mjs';
import { createDeliveryObserver } from '../../server-shared-course-2026-11-30/browser-late-flight/delivery-observer.mjs';
// Optional local-only capability state for physical browser revocation checks.
const sharedControlPath = process.env.VIDEOQ_SHARED_CONTROL;
const logPath = process.env.VIDEOQ_BROWSER_LOG ?? '/tmp/videoq-history-browser-requests.jsonl';
const populatedHistory = process.env.VIDEOQ_HISTORY === 'populated';
const deletableCourse = process.env.VIDEOQ_COURSE_DELETE === 'enabled';
let courseDeleted = false;
const history = [
  { id: 102, course: 42, asked_by: { user_id: 'fixture-learner', username: 'Fixture Learner', email: 'learner@example.test' }, question: 'Saved learner question', answer: fixtureAnswer, is_shared_origin: false, feedback: 'good', created_at: '2026-09-02T00:00:00.000Z' },
  { id: 101, course: 42, asked_by: null, question: 'Saved shared-link question', answer: fixtureAnswer, is_shared_origin: true, feedback: 'bad', created_at: '2026-09-01T00:00:00.000Z' },
];
const streamFixture = createStreamFixture({ controlPath: sharedControlPath, logPath });
const qaFixture = process.env.VIDEOQ_QA_WRITE === 'enabled' ? createQaFixture({ controlPath: sharedControlPath, logPath }) : null;
const api = { async fetch(request) {
  const url = new URL(request.url);
  const qaResponse = await qaFixture?.fetch(request);
  if (qaResponse) return qaResponse;
  if (url.pathname === '/api/auth/get-session') await appendFile(logPath, JSON.stringify({ kind: 'session-read', owner: request.headers.get('cookie')?.includes('better-auth.session_token=admin') ? 'admin' : request.headers.get('cookie')?.includes('better-auth.session_token=member') ? 'member' : 'visitor' }) + '\n');
  const names = url.pathname.slice('/api/trpc/'.length).split(',');
  if (deletableCourse && url.pathname === '/api/trpc/courses.delete' && request.method === 'POST') {
    const input = await request.json();
    if (input['0']?.id !== 42) throw new Error('Only synthetic course 42 can be deleted');
    courseDeleted = true;
    await appendFile(logPath, JSON.stringify({ kind: 'delete', input }) + '\n');
    return Response.json([{ result: { data: { success: true } } }]);
  }
  if (populatedHistory && url.pathname === '/api/chat/courses/42/history.csv') {
    await appendFile(logPath, JSON.stringify({ kind: 'csv', path: url.pathname }) + '\n');
    return new Response('id,question\r\n102,Saved learner question\r\n101,Saved shared-link question\r\n', { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="fixture-course-42.csv"', 'Cache-Control': 'no-store' } });
  }
  if (url.pathname === '/api/chat/messages/stream' && request.method === 'POST') {
    const input = await request.json();
    await appendFile(logPath, JSON.stringify({ kind: 'stream', path: url.pathname + url.search, input }) + '\n');
    const heldStream = await streamFixture.response(request, input);
    if (heldStream) return heldStream;
    return new Response(fixtureStreamEvents.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } });
  }
  if(url.pathname.startsWith('/api/trpc/')) await appendFile(logPath,JSON.stringify({kind:'trpc',path:url.pathname,input:url.searchParams.get('input')})+'\n');
  const response = await baseApi.fetch(request);
  if (sharedControlPath && names.includes('courses.shared')) {
    const control = JSON.parse(await readFile(sharedControlPath, 'utf8'));
    const inputs = JSON.parse(url.searchParams.get('input') ?? '{}');
    const data = await response.json();
    if (process.env.VIDEOQ_SHARED_MULTIVIDEO === 'enabled') for (const [index, name] of names.entries()) {
      if (name === 'courses.shared' && data[index]?.result?.data?.videos?.length === 1) {
        const original = data[index].result.data.videos[0];
        data[index].result.data.videos.push({ ...original, id: 8, order: 1, title: 'Synthetic second lecture' });
      }
    }
    const result = data.map((item, index) => control.revokedSlugs?.includes(inputs[index]?.slug)
      ? { error: { message: 'private revoked fixture diagnostic', code: -32004, data: { code: 'NOT_FOUND', httpStatus: 404, path: 'courses.shared' } } }
      : item);
    await appendFile(logPath, JSON.stringify({ kind: 'shared-authorize', slugs: names.map((name, index) => name === 'courses.shared' ? inputs[index]?.slug : null), revokedSlugs: control.revokedSlugs ?? [] }) + '\n');
    return Response.json(result);
  }
  if (url.pathname.startsWith('/api/trpc/') && ((populatedHistory && names.includes('chat.history')) || (courseDeleted && names.some(name => name === 'courses.get' || name === 'courses.list')))) {
    const data = await response.json();
    return Response.json(data.map((item, index) => {
      if (courseDeleted && names[index] === 'courses.get') return { error: { message: 'private deleted course fixture diagnostic', code: -32004, data: { code: 'NOT_FOUND', httpStatus: 404, path: 'courses.get' } } };
      if (courseDeleted && names[index] === 'courses.list') return { result: { data: { data: [], meta: { total: 0, limit: 24, offset: 0 } } } };
      if (populatedHistory && names[index] === 'chat.history') return { result: { data: { data: history, meta: { total: history.length, limit: 100, offset: 0 } } } };
      return item;
    }));
  }
  return response;
}};
if (!process.env.VIDEOQ_ORIGINAL_DIST) throw new Error('Set VIDEOQ_ORIGINAL_DIST to the original comparison build');
const renderer = await createRendererServer({ apiOrigin: 'https://api.fixture.invalid', release: 'fidelity-fixture', environment: 'test', fetchApi: request => api.fetch(request) });
const spa = createPerformanceServer({ authenticated: true, dist: process.env.VIDEOQ_ORIGINAL_DIST });
const apiHandler = createRequestListener(request => api.fetch(request));
const flightGate = createFlightGate({ controlPath: sharedControlPath, renderer: builtRenderer, logPath,
  runtime: { apiOrigin: 'https://api.fixture.invalid', release: 'fidelity-fixture', environment: 'test', fetchApi: request => api.fetch(request) } });
const identityFixture = createIdentityFixture(logPath);
const deliveryObserver = process.env.VIDEOQ_FLIGHT_OBSERVER === 'enabled' ? createDeliveryObserver(logPath) : null;
const flightReplay = createFlightReplay({ controlPath: sharedControlPath, renderer: builtRenderer, logPath,
  runtime: { apiOrigin: 'https://api.fixture.invalid', release: 'fidelity-fixture', environment: 'test', fetchApi: request => api.fetch(request) } });
const gateways = [];
for (const [mode, source] of [['rsc', renderer], ['spa', spa]]) {
  const gateway = createServer(async (request, response) => {
    if (process.env.VIDEOQ_FORCE_IDENTITY_ENCODING === 'enabled') request.headers['accept-encoding'] = 'identity';
    if (deliveryObserver?.(request, response)) return;
    if (streamFixture.control(request, response)) return;
    if (mode === 'rsc' && await flightReplay(request, response)) return;
    if (new URL(request.url, 'http://fixture.localhost').pathname === '/__fixture/identity') return identityFixture(request, response);
    if (mode === 'rsc' && await flightGate(request, response)) return;
    if (request.url.startsWith('/api/') || (qaFixture && request.url.startsWith('/__fixture/held-qa'))) return apiHandler(request, response);
    if (new URL(request.url, 'http://fixture.localhost').pathname === '/__fixture/media.webm') {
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
