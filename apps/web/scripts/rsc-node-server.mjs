import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { resolve, sep, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequestListener } from '@remix-run/node-fetch-server';
import { storageOrigins, extendStoragePolicy, hasSessionCookie, isPersonalizablePublicDocument } from './runtime-security.mjs';

const web = resolve(import.meta.dirname, '..');
const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };

/** The same prebuilt renderer used by workerd; this adapter owns only HTTP/files. */
export async function createRendererServer({ apiOrigin, release, environment = 'production',
  cspStorageOrigins = '', publicOrigin,
  fetchApi = fetch, dist = resolve(web, 'dist'), client = resolve(web, 'build/rsc/client'),
  rendererPath = resolve(web, 'build/rsc/server/index.js'), } = {}) {
  if (!apiOrigin || !release) throw new Error('VIDEOQ_API_ORIGIN and VIDEOQ_RELEASE are required');
  const allowedStorageOrigins = storageOrigins(cspStorageOrigins);
  const origin = new URL(apiOrigin);
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) throw new Error('Invalid API origin');
  const { default: renderer } = await import(pathToFileURL(rendererPath).href);
  const rules = await readFile(resolve(web, 'public/_headers'), 'utf8');
  const security = [...rules.matchAll(/^[ \t]+([^:\r\n]+):[ \t]*(.+)$/gm)].map(([, key, value]) => [key.trim(), value.trim()]);

  async function asset(request, roots = [client, dist]) {
    let pathname;
    try { pathname = decodeURIComponent(new URL(request.url).pathname); } catch { return null; }
    if (pathname.includes('\0') || pathname.includes('\\') || pathname.endsWith('.map') || /(?:^|\/)app-shell(?:\.html)?$/.test(pathname)) return null;
    for (const root of roots) {
      const target = resolve(root, `.${pathname}`);
      if (target !== resolve(root) && !target.startsWith(resolve(root) + sep)) continue;
      for (const file of [target, `${target}.html`, resolve(target, 'index.html')]) {
        try {
          const info = await stat(file);
          if (!info.isFile()) continue;
          const headers = new Headers(security);
          headers.set('Content-Type', contentTypes[extname(file)] ?? 'application/octet-stream');
          headers.set('Content-Length', String(info.size));
          headers.set('Cache-Control', pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
          if (environment !== 'production') headers.set('X-Robots-Tag', 'noindex, nofollow');
          return new Response(request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(file)), { headers });
        } catch (error) { if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error; }
      }
    }
    return null;
  }
  if (publicOrigin && (!['http:', 'https:'].includes(new URL(publicOrigin).protocol) || new URL(publicOrigin).origin !== publicOrigin)) throw new Error('Invalid public origin');
  const runtime = { publicOrigin, apiOrigin: origin.origin, release, environment, fetchApi,
    publicDocument: async (request) => await asset(request, [dist]) ?? new Response('Not Found', { status: 404 }), };
  const handle = async (request) => {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD' && !/^\/(?:en\/)?pricing\/(?:checkout|portal)$/.test(url.pathname)) return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    if (/^\/(?:en\/)?pricing\.html$/.test(url.pathname)) {
      url.pathname = url.pathname.slice(0, -5);
      return new Response(null, { status: 308, headers: { Location: url.pathname + url.search, 'Cache-Control': 'no-store' } });
    }
    if (url.pathname === '/health') return Response.json({ status: 'ok', release }, { headers: { 'Cache-Control': 'no-store' } });
    if (url.pathname === '/api' || url.pathname.startsWith('/api/') || url.pathname === '/.well-known' || url.pathname.startsWith('/.well-known/')) return new Response('Not Found', { status: 404 });
    try {
      const authenticatedHome = (url.pathname === '/' || url.pathname === '/en/' || isPersonalizablePublicDocument(url.pathname)) && hasSessionCookie(request.headers.get('Cookie'));
      const pricing = /^\/(?:en\/)?pricing(?:\/(?:checkout|portal))?$/.test(url.pathname);
      const file = !authenticatedHome && !pricing && await asset(request);
      if (!file && url.pathname.startsWith('/assets/')) return new Response('Not Found', { status: 404 });
      const response = file || await renderer.fetch(request, runtime);
      return response;
    } catch {
      return new Response('Temporarily unavailable', { status: 503, headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
    }
  };
  return createServer(createRequestListener(async (request) => {
    const response = await handle(request);
    if (!response.headers.has('X-Request-Id')) response.headers.set('X-Request-Id', crypto.randomUUID());
    if (response.status >= 500 && !request.signal.aborted) console.error(JSON.stringify({ event: 'web_renderer_failed', release,
      requestId: response.headers.get('X-Request-Id'), status: response.status }));
    for (const [key, value] of security) if (!response.headers.has(key)) response.headers.set(key, value);
    response.headers.set('Content-Security-Policy', extendStoragePolicy(response.headers.get('Content-Security-Policy'), allowedStorageOrigins));
    if (environment !== 'production') response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    if (!response.headers.has('Cache-Control')) response.headers.set('Cache-Control', 'private, no-store');
    if (request.method === 'HEAD') {
      await response.body?.cancel();
      return new Response(null, response);
    }
    return response;
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const server = await createRendererServer({ publicOrigin: process.env.VIDEOQ_PUBLIC_ORIGIN, apiOrigin: process.env.VIDEOQ_API_ORIGIN,
    cspStorageOrigins: process.env.VIDEOQ_CSP_STORAGE_ORIGINS,
    release: process.env.VIDEOQ_RELEASE ?? JSON.parse(await readFile(resolve(web, 'build/rsc/release.json'), 'utf8')).id,
    environment: process.env.ENVIRONMENT });
  server.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '0.0.0.0');
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
}
