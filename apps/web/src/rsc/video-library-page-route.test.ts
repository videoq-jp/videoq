import { describe, expect, it, vi } from 'vitest';
import api from '../../scripts/fixtures/rsc-api.mjs';
import { createRequestScope, withRequestScope } from '../server/request-scope.server';
import { loader } from './video-library-page-route';

const base = '10000000-0000-4000-8000-000000000001';
function setup(search = `?page=2&_append=${base}`, identity = 'member') {
  const fetchApi = vi.fn((request: Request) => api.fetch(request));
  const scope = createRequestScope(new Request(`https://web.example.test/en/videos/_page${search}`, { headers: { Cookie: `better-auth.session_token=${identity}; videoq.fixture.library=multi` } }), {
    apiOrigin: 'https://api.example.test', fetchApi, release: 'test', environment: 'test',
  });
  return { scope, fetchApi };
}
describe('isolated server library page loader', () => {
  it('returns only the requested server rows and session owner, without fetching account, stats or tags again', async () => {
    const { scope, fetchApi } = setup(`?page=2&tags=3&_append=${base}`);
    const result = await withRequestScope(scope, loader);
    expect(result.append).toMatchObject({ ok: true, base, subject: 'member', filter: '?tags=3', page: 2, hasNext: false });
    if (!result.append.ok) throw new Error('Missing rows');
    expect(result.append.items.props.videos).toHaveLength(1);
    expect(result.append.items.props.videos[0].id).toBe(56);
    const procedures = fetchApi.mock.calls.map(([request]) => new URL(request.url).pathname).filter(path => path.startsWith('/api/trpc/'));
    expect(procedures).toEqual(['/api/trpc/videos.list']);
  });
  it('returns a recoverable failure without leaking upstream errors', async () => {
    const { scope } = setup(undefined, 'library-unavailable');
    expect(await withRequestScope(scope, loader)).toEqual({ append: { ok: false, base } });
  });
  it('redirects an expired session before fetching rows', async () => {
    const { scope, fetchApi } = setup(`?page=3&q=lecture&tags=2&_append=${base}`, 'expired');
    try { await withRequestScope(scope, loader); throw new Error('Missing login redirect'); }
    catch (error) {
      expect(error).toMatchObject({ status: 302 });
      const redirect = new URL((error as Response).headers.get('Location')!, scope.request.url);
      expect(redirect.searchParams.get('next')).toBe('/en/videos?q=lecture&tags=2');
    }
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });
  it.each(['?page=2', '?page=2&_append=bad', `?page=1&_append=${base}`, `?page=2&q=bad%00text&_append=${base}`])('rejects invalid page input without a list query: %s', async search => {
    const { scope, fetchApi } = setup(search);
    await expect(withRequestScope(scope, loader)).rejects.toMatchObject({ status: 400 });
    expect(fetchApi.mock.calls.every(([request]) => !request.url.includes('/api/trpc/'))).toBe(true);
  });
});
