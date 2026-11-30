import { readFile, appendFile } from 'node:fs/promises';
import { createRequestListener } from '@remix-run/node-fetch-server';

/** Local-only gate: capture the complete real Flight before withholding delivery. */
export function createFlightGate({ controlPath, renderer, runtime, logPath, timeoutMs = 45000 }) {
  const records = new Map();
  const receipt = record => ({ id: record.id, path: record.path, phase: record.phase, bytes: record.bytes,
    status: record.status, aborted: record.aborted, includesViewer: record.includesViewer,
    ...(record.access ? { access: record.access } : {}) });
  const log = record => appendFile(logPath, JSON.stringify({ kind: 'held-flight', ...receipt(record) }) + '\n');
  return async function handle(incoming, outgoing) {
    if (!controlPath) return false;
    const url = new URL(incoming.url, 'http://fixture.localhost');
    if (url.pathname === '/__fixture/held-flight') {
      const record = records.get(url.searchParams.get('case'));
      outgoing.setHeader('Content-Type', 'application/json');
      outgoing.setHeader('Cache-Control', 'no-store');
      if (!record) { outgoing.writeHead(404); outgoing.end('null'); return true; }
      if (incoming.method === 'POST') record.release();
      outgoing.end(JSON.stringify(receipt(record))); return true;
    }
    if (!url.pathname.endsWith('.rsc')) return false;
    const { holdFlight: hold } = JSON.parse(await readFile(controlPath, 'utf8'));
    if (!hold || hold.path !== url.pathname || !/^[a-z0-9-]{1,40}$/.test(hold.id) || records.has(hold.id)) return false;
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const record = { id: hold.id, path: url.pathname, phase: 'rendering', bytes: 0, status: null,
      aborted: false, includesViewer: false, release };
    records.set(hold.id, record);
    await log(record);
    const listener = createRequestListener(async request => {
      request.signal.addEventListener('abort', () => { record.aborted = true; void log(record); }, { once: true });
      try {
        const response = await renderer.fetch(request, runtime);
        const body = await response.arrayBuffer();
        record.bytes = body.byteLength; record.status = response.status;
        const payload = new TextDecoder().decode(body);
        record.includesViewer = payload.includes('計測用の講義動画');
        // Record only the public synthetic access identity, not the whole Flight.
        try {
          const root = JSON.parse(payload.split('\n').find(line => line.startsWith('0:')).slice(2));
          const access = Object.values(root.loaderData ?? {}).find(value => value?.access)?.access;
          if (access) record.access = { ok: access.ok, subject: access.subject, slug: access.slug, courseId: access.courseId };
        } catch { /* Viewer responses need not contain an interaction resource. */ }
        record.phase = 'ready'; await log(record);
        const timer = setTimeout(() => { record.phase = 'expired'; release(); }, timeoutMs);
        try { await gate; } finally { clearTimeout(timer); }
        if (record.phase === 'expired') { await log(record); return new Response('Fixture hold expired', { status: 503 }); }
        record.phase = 'released'; await log(record);
        return new Response(body, response);
      } catch (error) { record.phase = 'failed'; await log(record); throw error; }
    });
    listener(incoming, outgoing);
    return true;
  };
}
