// Synthetic API for a fully local workerd Service Binding. Never deployed.
import { fixtureProcedure, fixtureProfile, fixtureSession } from '../performance-fixtures.mjs';
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const cookie = request.headers.get('Cookie') ?? '';
    const member = /(?:^|;\s*)better-auth\.session_token=[^;]+/.test(cookie);
    const identity = cookie.includes('=admin') ? 'admin' : 'member';
    const updated = cookie.includes('videoq.fixture.revision=updated');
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
    if (url.pathname === '/api/auth/sign-out' && request.method === 'POST') {
      if (cookie.includes('=logout-failed')) return new Response(null, { status: 503 });
      return Response.json({ success: true }, { headers: { 'Set-Cookie': 'better-auth.session_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' } });
    }
    if (url.pathname === '/api/teaching/connections') return Response.json({ connections: [] });
    if (url.pathname === '/api/auth/get-session') return Response.json(member ? {
      ...fixtureSession,
      user: { ...fixtureSession.user, id: identity },
      session: { ...fixtureSession.session, userId: identity, expiresAt: cookie.includes('=expired') ? '2000-01-01T00:00:00Z' : '2099-01-01T00:00:00Z' },
    } : null);
    if (url.pathname.startsWith('/api/trpc/')) {
      const names = url.pathname.slice('/api/trpc/'.length).split(',');
      const inputs = request.method === 'POST' ? await request.json() : JSON.parse(url.searchParams.get('input') ?? '{}');
      return Response.json(names.map((name, index) => {
        if ((name === 'account.me' || name === 'billing.checkout') && cookie.includes('=denied')) return { error: { message: 'private authorization error', code: -32003, data: { code: 'FORBIDDEN', httpStatus: 403, path: name } } };
        if (name === 'account.me') return { result: { data: { ...fixtureProfile, id: identity, username: identity === 'admin' ? '管理者fixture' : updated ? '更新後ユーザー' : fixtureProfile.username, plan_code: cookie.includes('=subscriber') ? 'basic' : 'free', is_admin: identity === 'admin' } } };
        if (name === 'videos.statusCounts' && updated) return { result: { data: { ...fixtureProcedure(name, inputs[index] ?? {}, { origin: url.origin }), total: 2, completed: 2 } } };
        if (name === 'billing.plans') return { result: { data: fixtureProcedure(name, inputs[index] ?? {}, { origin: url.origin }).map(plan => ({ ...plan,
          lookup_key: plan.lookup_key?.replace('_month', '_monthly').replace('_year', '_yearly') ?? null,
          currency: inputs[index]?.locale === 'en' ? 'usd' : 'jpy',
          unit_amount: plan.code === 'free' ? 0 : (inputs[index]?.locale === 'en' ? (plan.code === 'basic' ? 1234 : 2876) : (plan.code === 'basic' ? 1620 : 4320)) * (plan.interval === 'year' ? 10 : 1),
        })) } };
        if (name === 'billing.checkout' || name === 'billing.portal') return { result: { data: { url: name === 'billing.checkout' ? 'https://checkout.stripe.com/c/pay/test-fixture' : 'https://billing.stripe.com/p/session/test-fixture' } } };
        if (name === 'courses.shared' && inputs[index]?.slug === 'revoked') return {
          error: { message: 'private API error', code: -32004, data: { code: 'NOT_FOUND', httpStatus: 404, path: name } },
        };
        return { result: { data: fixtureProcedure(name, inputs[index] ?? {}, { origin: url.origin }) } };
      }));
    }
    return new Response('Unimplemented test API', { status: 501 });
  },
};
