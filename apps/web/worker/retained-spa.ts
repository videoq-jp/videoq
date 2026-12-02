import spa from './index';
import headerRules from '../public/_headers';

// The trusted producer supplies this literal at bundle time. It is not selected
// by a request, cookie, artifact manifest, or a mutable runtime binding.
declare const VIDEOQ_SPA_PROFILE: string;
const profile = typeof VIDEOQ_SPA_PROFILE === 'undefined' ? null : VIDEOQ_SPA_PROFILE;
const securityHeaders = Object.fromEntries([...headerRules.matchAll(/^[ \t]+([^:\r\n]+):[ \t]*(.+)$/gm)]
  .map(([, name, value]) => [name.trim(), value.trim()]));

export default {
  async fetch(request, env) {
    const health = new URL(request.url).pathname === '/__health/web';
    if (profile !== 'bridge-spa' && profile !== 'recovery-spa') {
      return new Response('Temporarily unavailable', { status: 503, headers: { ...securityHeaders, 'Cache-Control': 'no-store' } });
    }
    if (health && request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { ...securityHeaders, Allow: 'GET, HEAD', 'Cache-Control': 'no-store' } });
    }
    // No tag, timestamp, credentials, bindings or upstream errors enter health.
    if (!env.VERSION?.id || !/^[a-zA-Z0-9_-]+$/.test(env.VERSION.id)) {
      return new Response(null, { status: 503, headers: { ...securityHeaders, 'Cache-Control': 'no-store' } });
    }
    if (health) {
      return new Response(request.method === 'HEAD' ? null : JSON.stringify({ status: 'ok', release: env.VERSION.id, profile }), {
        headers: { ...securityHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
      });
    }
    const original = await spa.fetch(request, env);
    if (!original.headers.get('Content-Type')?.includes('text/html')) return original;
    const response = new Response(original.body, original);
    response.headers.set('X-VideoQ-Release', env.VERSION.id);
    response.headers.set('X-VideoQ-Profile', profile);
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.delete('ETag');
    response.headers.delete('Last-Modified');
    return response;
  },
} satisfies ExportedHandler<WebEnv>;
