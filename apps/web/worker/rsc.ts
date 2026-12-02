import renderer from '../build/rsc/server/index.js';
import { serve } from './index';
import headerRules from '../public/_headers';

const securityHeaders = [...headerRules.matchAll(/^[ \t]+([^:\r\n]+):[ \t]*(.+)$/gm)]
  .map(([, key, value]) => [key.trim(), value.trim()] as const);

export default {
  async fetch(request, env) {
    const requestId = crypto.randomUUID();
    try {
      const health = new URL(request.url).pathname === '/__health/web';
      const original = health ? Response.json({ status: 'ok', release: env.VERSION.id }, {
        headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
      }) : await serve(request, env, (page) => renderer.fetch(page, {
        apiOrigin: new URL(page.url).origin,
        fetchApi: (apiRequest) => env.API.fetch(apiRequest, { signal: apiRequest.signal }),
        release: env.VERSION.id,
        environment: env.ENVIRONMENT,
        publicDocument: (document) => env.ASSETS.fetch(document),
      }));
      if (request.method === 'HEAD') await original.body?.cancel();
      const response = new Response(request.method === 'HEAD' ? null : original.body, original);
      if (!response.headers.has('X-Request-Id')) response.headers.set('X-Request-Id', requestId);
      for (const [key, value] of securityHeaders) {
        // The renderer supplies a nonce-bearing CSP for streamed HTML.
        if (!response.headers.has(key)) response.headers.set(key, value);
      }
      if (env.ENVIRONMENT !== 'production') response.headers.set('X-Robots-Tag', 'noindex, nofollow');
      if (response.status >= 500 && !request.signal.aborted) console.error(JSON.stringify({ event: 'web_renderer_failed', release: env.VERSION.id,
        requestId: response.headers.get('X-Request-Id'), status: response.status }));
      return response;
    } catch {
      if (!request.signal.aborted) console.error(JSON.stringify({ event: 'web_renderer_failed', release: env.VERSION.id, requestId, status: 503 }));
      return new Response('Temporarily unavailable', { status: 503,
        headers: { ...Object.fromEntries(securityHeaders), 'X-Request-Id': requestId, 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
    }
  },
} satisfies ExportedHandler<WebEnv>;
