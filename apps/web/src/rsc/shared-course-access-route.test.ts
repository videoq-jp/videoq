import { createRequestScope, withRequestScope } from '../server/request-scope.server';
import api from '../../scripts/fixtures/rsc-api.mjs';
import { loader } from './shared-course-access-route';

const view = '10000000-0000-4000-8000-000000000001', token = '20000000-0000-4000-8000-000000000002';
const query = `_view=${view}&_request=${token}`;
function setup({ identity, shareStatus, sessionStatus, path = `/en/share/sample/_access?${query}` }: { identity?: string; shareStatus?: number; sessionStatus?: number; path?: string } = {}) {
  const fetchApi = vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    if (url.pathname === '/api/auth/get-session' && sessionStatus) return new Response(null, { status: sessionStatus });
    if (url.pathname === '/api/trpc/courses.shared' && shareStatus) return Response.json([{ error: { message: 'private capability diagnostic', code: -32603, data: { httpStatus: shareStatus } } }]);
    return api.fetch(request);
  });
  const scope = createRequestScope(new Request(`https://web.test${path}`, { headers: identity ? { Cookie: `better-auth.session_token=${identity}` } : {} }), { apiOrigin: 'https://api.test', fetchApi, release: 'test', environment: 'test' });
  return { load: () => withRequestScope(scope, loader), fetchApi };
}

it.each(['/share/sample/_access', '/en/share/sample/_access'])('returns only public interaction IDs and the current cookie identity at %s', async path => {
  const { load, fetchApi } = setup({ identity: 'member', path: `${path}?${query}` });
  const result = await load();
  expect(result.data.access).toEqual({ ok: true, view, request: token, slug: 'sample', courseId: 42, subject: 'member', expiresAt: '2099-01-01T00:00:00Z' });
  expect(JSON.stringify(result)).not.toMatch(/email|username|session_token|transcript|"videos"|"course"|"user"|"session"/);
  expect(fetchApi).toHaveBeenCalledTimes(2);
  expect(fetchApi.mock.calls.map(([request]) => new URL(request.url).pathname).sort()).toEqual(['/api/auth/get-session', '/api/trpc/courses.shared']);
});
it.each([undefined, 'expired'])('identifies an anonymous or expired visitor without requiring a private course lookup: %s', async identity => {
  const result = await setup({ identity }).load();
  expect(result.data.access).toMatchObject({ ok: true, subject: null, expiresAt: null });
});
it('treats a denied personal identity as a visitor only when the shared API itself allows access', async () => {
  expect((await setup({ identity: 'member', sessionStatus: 403 }).load()).data.access).toMatchObject({ ok: true, subject: null, expiresAt: null });
  expect(await setup({ identity: 'member', sessionStatus: 403, shareStatus: 403 }).load()).toMatchObject({ data: { access: { ok: false, status: 403 } }, init: { status: 403 } });
});
it.each([401, 403, 404, 410, 500])('preserves shared admission status and sanitizes failure %s', async shareStatus => {
  const result = await setup({ identity: 'member', shareStatus }).load();
  const status = shareStatus === 500 ? 503 : shareStatus;
  expect(result).toMatchObject({ data: { access: { ok: false, view, request: token, status } }, init: { status } });
  expect(JSON.stringify(result)).not.toMatch(/private capability diagnostic|subject|expiresAt/);
});
it('does not authorize a cached identity when the session service is unavailable', async () => {
  expect(await setup({ identity: 'member', sessionStatus: 500 }).load()).toMatchObject({ data: { access: { ok: false, status: 503 } }, init: { status: 503 } });
});
it.each(['', `_view=bad&_request=${token}`, `_view=${view}&_request=bad`])('rejects malformed interaction identifiers before API access: %s', async query => {
  const { load, fetchApi } = setup({ path: `/share/sample/_access?${query}` });
  await expect(load()).rejects.toMatchObject({ status: 400 }); expect(fetchApi).not.toHaveBeenCalled();
});
it('isolates simultaneous visitor and signed-in checks', async () => {
  const [visitor, member] = await Promise.all([setup().load(), setup({ identity: 'member' }).load()]);
  expect(visitor.data.access).toMatchObject({ ok: true, subject: null });
  expect(member.data.access).toMatchObject({ ok: true, subject: 'member' });
});
