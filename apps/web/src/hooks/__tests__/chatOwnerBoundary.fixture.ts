import { createServer, request, type Server, type ServerResponse } from 'node:http';
import { createHash } from 'node:crypto';

export const observations: Record<string, unknown>[] = [];
export const records: { signal: AbortSignal; question: string; release: () => void }[] = [];
export const observe = (event: string, data: Record<string, unknown> = {}) => observations.push({ event, ...data });
let server: Server;
export let origin = '';
export async function start() {
  server = createServer((req, res: ServerResponse) => { void (async () => {
    const chunks = []; for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const body = JSON.parse(Buffer.concat(chunks).toString());
    const question = body.messages[0].content as string;
    observe('http-post', { method: req.method, path: req.url, question, conversation: body.conversation_id });
    res.on('close', () => observe('http-response-closed', { question, finished: res.writableFinished }));
    const record = records.find(r => r.question === question && !('ready' in r));
    if (!record) throw new Error('Missing transport record');
    const text = question === '旧質問sentinel' ? '旧回答秘密sentinel' : '正常回答-日本語';
    const bytes = new TextEncoder().encode(`data: ${JSON.stringify({ type: 'text_delta', segmentIndex: 0, text })}\n\ndata: ${JSON.stringify({ type: 'done', chat_log_id: 42, feedback: null })}\n\n`);
    const offset = Buffer.from(bytes).indexOf(Buffer.from(text.slice(0, 1))) + 1;
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'private, no-store' });
    res.flushHeaders();
    Object.assign(record, { ready: true, release: () => {
      observe('http-body-offered', { question, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), signalAborted: record.signal.aborted, terminalAcknowledgmentOffered: 1 });
      res.write(bytes.slice(0, offset)); res.end(bytes.slice(offset));
    } });
  })().catch(() => { res.destroy(new Error('Synthetic HTTP fixture failed')); }); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('No fixture port');
  origin = `http://127.0.0.1:${address.port}`;
}
export async function stop() { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
export function reset() { observations.length = 0; records.length = 0; }

/** Test-only noncooperative HTTP transport; never changes the real app signal. */
export async function transport(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== origin || init?.method !== 'POST' || !url.pathname.endsWith('/chat/messages/stream') || !init.signal) throw new Error('Unexpected transport');
  if (typeof init.body !== 'string') throw new Error('Expected serialized chat body');
  const body = init.body;
  const question = JSON.parse(body).messages[0].content as string;
  const record = { signal: init.signal, question, release: () => { throw new Error('Response not ready'); } };
  records.push(record);
  init.signal.addEventListener('abort', () => observe('real-signal-abort', { question }), { once: true });
  return new Promise((resolve, reject) => {
    // The synthetic transport intentionally ignores abort for this HTTP socket.
    // Production ApiClient still passes and aborts its real signal unchanged.
    const outgoing = request(url, { method: 'POST', headers: init.headers as Record<string, string> }, incoming => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          incoming.on('data', chunk => { observe('reader-network-bytes', { question, bytes: chunk.length, signalAborted: record.signal.aborted }); controller.enqueue(new Uint8Array(chunk)); });
          incoming.on('end', () => controller.close());
          incoming.on('error', error => controller.error(error));
        },
        cancel() { observe('reader-cancel', { question }); incoming.destroy(); },
      });
      resolve(new Response(stream, { status: incoming.statusCode, headers: { 'content-type': 'text/event-stream' } }));
    });
    outgoing.on('error', reject); outgoing.end(body);
  });
}
