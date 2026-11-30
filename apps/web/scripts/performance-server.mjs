// Production assets + synthetic API on loopback only. Never forwards to a real API.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { fixtureProcedure, fixtureSession, fixtureStreamEvents } from './performance-fixtures.mjs';

const web = resolve(import.meta.dirname, '..');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.webm': 'video/webm', '.mp4': 'video/mp4', '.webp': 'image/webp', '.woff2': 'font/woff2', '.vtt': 'text/vtt' };

async function body(request) {
  const parts = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw new Error('Fixture body exceeds 2 MiB');
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

export function createPerformanceServer({ authenticated = false, dist = resolve(web, 'dist'), eventDelayMs = 150, renderHtml } = {}) {
  const requests = [];
  let uploaded = false;
  let conversationId;
  const server = createServer(async (request, response) => {
    const started = performance.now();
    const cpu = process.cpuUsage();
    const url = new URL(request.url, 'http://127.0.0.1');
    const entry = { method: request.method, path: url.pathname, status: null, elapsedMs: null, processCpuMicroseconds: null, encodedResponseBodyBytes: 0 };
    if (url.pathname !== '/__fixture/requests') requests.push(entry);
    response.on('close', () => {
      const used = process.cpuUsage(cpu);
      entry.status = response.statusCode;
      entry.elapsedMs = performance.now() - started;
      entry.processCpuMicroseconds = used.user + used.system;
      entry.aborted = !response.writableFinished;
      entry.contentType = response.getHeader('Content-Type') ?? null;
      entry.contentEncoding = response.getHeader('Content-Encoding') ?? 'identity';
    });
    const send = (status, value, type = 'application/json') => {
      response.statusCode = status;
      response.setHeader('Content-Type', type);
      response.setHeader('Cache-Control', 'no-store');
      const payload = type === 'application/json' ? JSON.stringify(value) : value;
      entry.encodedResponseBodyBytes = Buffer.byteLength(payload);
      response.end(payload);
    };
    try {
      if (url.pathname === '/__fixture/requests') return send(200, { authenticated, requests });
      if (url.pathname === '/__fixture/reset' && request.method === 'POST') {
        uploaded = false;
        conversationId = undefined;
        return send(200, { success: true });
      }
      if (url.pathname === '/api/auth/get-session') return send(200, authenticated ? fixtureSession : null);
      if (url.pathname.startsWith('/api/trpc/')) {
        const names = decodeURIComponent(url.pathname.slice('/api/trpc/'.length)).split(',');
        const inputs = JSON.parse(request.method === 'GET' ? url.searchParams.get('input') ?? '{}' : (await body(request)).toString() || '{}');
        const origin = `http://127.0.0.1:${server.address().port}`;
        const results = names.map((name, i) => {
          const input = url.searchParams.get('batch') === '1' ? inputs[i] ?? {} : inputs;
          if (name === 'videos.confirmUpload') uploaded = true;
          return { result: { data: fixtureProcedure(name, input, { origin, uploaded, conversationId }) } };
        });
        return send(200, url.searchParams.get('batch') === '1' ? results : results[0]);
      }
      if (url.pathname === '/api/chat/messages/stream' && request.method === 'POST') {
        const input = JSON.parse((await body(request)).toString());
        conversationId = input.conversation_id;
        response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
        let index = 0;
        const timer = setInterval(() => {
          if (index >= fixtureStreamEvents.length) { clearInterval(timer); response.end(); return; }
          const frame = `data: ${JSON.stringify(fixtureStreamEvents[index++])}\n\n`;
          entry.encodedResponseBodyBytes += Buffer.byteLength(frame);
          response.write(frame);
          if (index === fixtureStreamEvents.length) { clearInterval(timer); response.end(); }
        }, eventDelayMs);
        response.on('close', () => clearInterval(timer));
        return;
      }
      if (url.pathname === '/__fixture/upload' && request.method === 'PUT') { await body(request); return send(200, { success: true }); }
      if (url.pathname.startsWith('/api/') || (request.method !== 'GET' && request.method !== 'HEAD')) return send(501, { error: `Unimplemented fixture endpoint: ${request.method} ${url.pathname}` });
      if (renderHtml && /^\/(?:en\/)?pricing$/.test(url.pathname)) {
        const rendered = await renderHtml(new URL(request.url, `http://127.0.0.1:${server.address().port}`));
        response.statusCode = rendered.status;
        for (const [key, value] of rendered.headers) if (!['content-length', 'content-encoding', 'transfer-encoding'].includes(key)) response.setHeader(key, value);
        let bytes = Buffer.from(await rendered.arrayBuffer());
        response.setHeader('Vary', 'Accept-Encoding');
        if (/\bgzip\b/.test(request.headers['accept-encoding'] ?? '')) { bytes = gzipSync(bytes, { level: 9 }); response.setHeader('Content-Encoding', 'gzip'); }
        response.setHeader('Content-Length', bytes.length);
        entry.encodedResponseBodyBytes = request.method === 'HEAD' ? 0 : bytes.length;
        response.end(request.method === 'HEAD' ? undefined : bytes);
        return;
      }
      let file;
      if (url.pathname === '/__fixture/media.webm') file = resolve(web, '.storybook/fixtures/media/preview.webm');
      else {
        const target = resolve(dist, `.${decodeURIComponent(url.pathname)}`);
        if (!target.startsWith(resolve(dist) + sep) && target !== resolve(dist)) return send(400, { error: 'Invalid path' });
        for (const candidate of [target, `${target}.html`, resolve(target, 'index.html')]) {
          try { if ((await stat(candidate)).isFile()) { file = candidate; break; } } catch { /* try next representation */ }
        }
        if (!file && !extname(url.pathname)) file = resolve(dist, 'app-shell.html');
      }
      if (!file) return send(404, { error: 'Fixture asset not found' });
      let bytes = await readFile(file);
      response.setHeader('Content-Type', mime[extname(file)] ?? 'application/octet-stream');
      response.setHeader('Cache-Control', url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
      response.setHeader('Vary', 'Accept-Encoding');
      // Preserve the application CSP; the fixture server changes API data only.
      const headers = await readFile(resolve(web, 'public/_headers'), 'utf8');
      response.setHeader('Content-Security-Policy', headers.match(/^\s+Content-Security-Policy: (.+)$/m)[1]);
      if (/\bgzip\b/.test(request.headers['accept-encoding'] ?? '') && /\.(html|js|css|json|svg)$/.test(file)) {
        bytes = gzipSync(bytes, { level: 9 });
        response.setHeader('Content-Encoding', 'gzip');
      }
      // Small seekable media fixture; Range support prevents loading the real demo.
      if (request.headers.range && /\.(webm|mp4)$/.test(file)) {
        const match = request.headers.range.match(/^bytes=(\d+)-(\d*)$/);
        if (!match) return send(416, { error: 'Invalid fixture range' });
        const start = Number(match[1]);
        const end = Math.min(Number(match[2] || bytes.length - 1), bytes.length - 1);
        if (start > end) { response.setHeader('Content-Range', `bytes */${bytes.length}`); response.writeHead(416); response.end(); return; }
        response.statusCode = 206;
        response.setHeader('Content-Range', `bytes ${start}-${end}/${bytes.length}`);
        response.setHeader('Accept-Ranges', 'bytes');
        bytes = bytes.subarray(start, end + 1);
      }
      response.setHeader('Content-Length', bytes.length);
      entry.encodedResponseBodyBytes = request.method === 'HEAD' ? 0 : bytes.length;
      response.end(request.method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      if (response.headersSent) response.destroy(error);
      else send(501, { error: error.message });
    }
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const authenticated = process.argv.includes('--authenticated');
  const portIndex = process.argv.indexOf('--port');
  const port = portIndex === -1 ? (authenticated ? 4181 : 4180) : Number(process.argv[portIndex + 1]);
  const server = createPerformanceServer({ authenticated });
  server.listen(port, '127.0.0.1', () => console.log(`Synthetic API + production assets (${authenticated ? 'admin' : 'anonymous'}): http://127.0.0.1:${server.address().port}`));
}
