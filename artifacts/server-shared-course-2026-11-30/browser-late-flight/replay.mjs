import { appendFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequestListener } from '@remix-run/node-fetch-server';

// Local stale-cache experiment: replay an authentic earlier response into a
// later live HTTP request. This is not delivery on the original aborted request.
export function createFlightReplay({ controlPath, renderer, runtime, logPath }) {
  const records = new Map();
  const receipt = r => ({ id: r.id, phase: r.phase, capturedRequest: r.capturedRequest, liveRequest: r.liveRequest,
    bytes: r.body?.byteLength ?? 0, sha256: r.sha256, aborted: r.aborted, finished: r.finished });
  const log = r => appendFile(logPath, JSON.stringify({ kind: 'replayed-flight', ...receipt(r) }) + '\n');
  return async (incoming, outgoing) => {
    if (!controlPath) return false;
    const url = new URL(incoming.url, 'http://fixture.localhost');
    if (url.pathname === '/__fixture/replayed-flight') {
      const record = records.get(url.searchParams.get('case'));
      if (incoming.method === 'POST') record?.release?.();
      outgoing.setHeader('Content-Type', 'application/json');
      outgoing.end(JSON.stringify(record ? receipt(record) : null)); return true;
    }
    const { replayFlight: config } = JSON.parse(await readFile(controlPath, 'utf8'));
    if (!config || config.path !== url.pathname || !/^[a-z0-9-]{1,40}$/.test(config.id)) return false;
    let record = records.get(config.id);
    if (record && record.phase !== 'captured') return false;
    if (!record) {
      record = { id: config.id, phase: 'capturing', capturedRequest: url.searchParams.get('_request'), aborted: false, finished: false };
      records.set(config.id, record);
      const listener = createRequestListener(async request => {
        const response = await renderer.fetch(request, runtime);
        record.body = await response.arrayBuffer(); record.headers = response.headers; record.status = response.status;
        if (response.status !== 200) throw new Error('Expected allowed synthetic Flight');
        record.sha256 = createHash('sha256').update(new Uint8Array(record.body)).digest('hex');
        record.phase = 'captured'; await log(record);
        return new Response(record.body, response);
      });
      listener(incoming, outgoing); return true;
    }
    record.liveRequest = url.searchParams.get('_request'); record.phase = 'holding-replay';
    if (!record.liveRequest || record.liveRequest === record.capturedRequest) throw new Error('Replay must target a different nonce');
    outgoing.once('finish', () => { record.finished = true; void log(record); });
    const listener = createRequestListener(async request => {
      request.signal.addEventListener('abort', () => { record.aborted = true; void log(record); }, { once: true });
      await log(record);
      await new Promise(resolve => {
        const timer = setTimeout(() => { record.phase = 'expired'; resolve(); }, 45000);
        record.release = () => { clearTimeout(timer); record.phase = 'released'; resolve(); };
      });
      await log(record);
      return record.phase === 'expired' ? new Response('Replay expired', { status: 503 }) : new Response(record.body, { status: record.status, headers: record.headers });
    });
    listener(incoming, outgoing); return true;
  };
}
