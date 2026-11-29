// Synthetic API for a fully local workerd Service Binding. Never deployed.
import { fixtureProcedure, fixtureProfile, fixtureSession } from '../performance-fixtures.mjs';
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const cookie = request.headers.get('Cookie') ?? '';
    const member = cookie.includes('better-auth.session_token=');
    if (cookie.includes('=cancel')) return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(new Response(null, { status: 504 })), 5000);
      request.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        console.log('fixture_api_cancelled');
        resolve(new Response(null, { status: 499 }));
      }, { once: true });
      console.log('fixture_api_waiting');
    });
    if (cookie.includes('=unavailable')) return new Response(null, { status: 500 });
    if (url.pathname === '/api/teaching/connections') return Response.json({ connections: [] });
    if (url.pathname === '/api/auth/get-session') return Response.json(member ? {
      ...fixtureSession,
      user: { ...fixtureSession.user, id: cookie.includes('=admin') ? 'admin' : 'member' },
      session: { ...fixtureSession.session, expiresAt: cookie.includes('=expired') ? '2000-01-01T00:00:00Z' : '2099-01-01T00:00:00Z' },
    } : null);
    if (url.pathname.startsWith('/api/trpc/')) {
      const names = url.pathname.slice('/api/trpc/'.length).split(',');
      const inputs = JSON.parse(url.searchParams.get('input') ?? '{}');
      return Response.json(names.map((name, index) => {
        if (name === 'account.me') return { result: { data: { ...fixtureProfile, is_admin: cookie.includes('=admin') } } };
        if (name === 'courses.shared' && inputs[index]?.slug === 'revoked') return {
          error: { message: 'private API error', code: -32004, data: { code: 'NOT_FOUND', httpStatus: 404, path: name } },
        };
        return { result: { data: fixtureProcedure(name, inputs[index] ?? {}, { origin: url.origin }) } };
      }));
    }
    return new Response('Unimplemented test API', { status: 501 });
  },
};
