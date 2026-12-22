import { readFile, appendFile } from 'node:fs/promises';

/** Keep one synthetic SSE answer open after its first visible text delta. */
export function createStreamFixture({ controlPath, logPath }) {
  const records = new Map();
  const encode = event => new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
  const receipt = record => ({ id: record.id, phase: record.phase, aborted: record.aborted,
    cancelled: record.cancelled, released: record.released, tailEnqueued: record.tailEnqueued });
  const log = record => appendFile(logPath, JSON.stringify({ kind: 'held-stream', ...receipt(record) }) + '\n');
  return {
    control(incoming, outgoing) {
      const url = new URL(incoming.url, 'http://fixture.localhost');
      if (url.pathname !== '/__fixture/held-stream') return false;
      const record = records.get(url.searchParams.get('case'));
      outgoing.setHeader('Content-Type', 'application/json'); outgoing.setHeader('Cache-Control', 'no-store');
      if (!record) { outgoing.writeHead(404); outgoing.end('null'); return true; }
      if (incoming.method === 'POST') record.release();
      outgoing.end(JSON.stringify(receipt(record))); return true;
    },
    async response(request, input) {
      if (!controlPath) return null;
      const { holdStream: hold } = JSON.parse(await readFile(controlPath, 'utf8'));
      if (!hold || !/^[a-z0-9-]{1,40}$/.test(hold.id) || input.messages?.at(-1)?.content !== hold.question || records.has(hold.id)) return null;
      const record = { id: hold.id, phase: 'starting', aborted: false, cancelled: false, released: false, tailEnqueued: false };
      records.set(hold.id, record);
      let controller, timer;
      const cancelled = () => { record.cancelled = true; clearTimeout(timer); record.phase = 'cancelled'; void log(record); };
      const body = new ReadableStream({
        start(stream) {
          controller = stream;
          controller.enqueue(encode({ type: 'text_delta', segmentIndex: 0, text: 'OLD OWNER PARTIAL ANSWER' }));
          record.phase = 'partial'; void log(record);
          timer = setTimeout(() => { record.phase = 'expired'; controller.close(); void log(record); }, 120000);
        },
        cancel: cancelled,
      });
      request.signal.addEventListener('abort', () => { record.aborted = true; void log(record); }, { once: true });
      record.release = () => {
        record.released = true; clearTimeout(timer);
        if (!record.cancelled && record.phase !== 'expired') {
          controller.enqueue(encode({ type: 'text_delta', segmentIndex: 0, text: ' OLD OWNER LATE TAIL' }));
          controller.enqueue(encode({ type: 'done', chat_log_id: 101, feedback: null, feedback_token: 'fixture-feedback-only' }));
          controller.close(); record.tailEnqueued = true; record.phase = 'released';
        }
        void log(record);
      };
      return new Response(body, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } });
    },
  };
}
