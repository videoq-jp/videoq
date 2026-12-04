import { describe, expect, it, vi } from 'vitest';
import api from '../../scripts/fixtures/rsc-api.mjs';
import { createRequestScope, withRequestScope } from './request-scope.server';
import { dashboardData, dashboardLoader } from './dashboard.server';
import { serverTranslations } from './translations.server';

function scope(identity: string | null, locale: 'ja' | 'en' = 'ja', preference?: 'ja' | 'en', search = '') {
  const fetchApi = vi.fn((request: Request) => api.fetch(request));
  const context = createRequestScope(new Request(`https://web.example.test/${locale === 'en' ? 'en/' : ''}${search}`, {
    headers: identity ? { Cookie: `better-auth.session_token=${identity}${preference ? `; videoq.locale=${preference}` : ''}` } : {},
  }), { apiOrigin: 'https://api.example.test', fetchApi, release: 'dashboard-test', environment: 'test' });
  return { context, fetchApi };
}

describe('server dashboard initial reads', () => {
  it('shares loader/render data within one request and keeps independent reads in one batch', async () => {
    const { context, fetchApi } = scope('member');
    await withRequestScope(context, async () => {
      const [first, second] = await Promise.all([dashboardData(), dashboardData()]);
      expect(first).toBe(second);
      expect(first.account.username).toBe('計測ユーザー');
      expect(first.statistics.total).toBe(1);
      expect(first.guide.currentKey).toBe('ask');
    });
    const paths = fetchApi.mock.calls.map(([request]) => new URL(request.url).pathname);
    expect(paths.filter(path => path === '/api/auth/get-session')).toHaveLength(1);
    expect(paths.filter(path => path.includes('/api/trpc/'))).toHaveLength(2);
    const procedures = paths.filter(path => path.startsWith('/api/trpc/')).flatMap(path => path.slice('/api/trpc/'.length).split(','));
    expect(procedures.sort()).toEqual(['account.me', 'chat.history', 'courses.list', 'videos.list', 'videos.statusCounts']);
  });

  it('does not share account data or request language across users', async () => {
    const admin = scope('admin', 'en');
    const member = scope('member');
    const results = await Promise.all([admin, member].map(({ context }) => withRequestScope(context, async () => {
      await Promise.resolve();
      return dashboardData();
    })));
    expect(results.map(model => model.account.id)).toEqual(['admin', 'member']);
    expect(results.map(model => model.account.is_admin)).toEqual([true, false]);
    for (const [entry, language] of [[admin, 'en'], [member, 'ja']] as const) {
      expect(entry.fetchApi.mock.calls.every(([request]) => request.headers.get('Accept-Language') === language)).toBe(true);
    }
  });

  it.each([null, 'expired'])('returns anonymous home to a native document without private queries: %s', async identity => {
    const { context, fetchApi } = scope(identity, 'en');
    await withRequestScope(context, async () => {
      try { await dashboardData(); throw new Error('Expected a document redirect'); }
      catch (error) {
        expect(error).toBeInstanceOf(Response);
        const response = error as Response;
        expect(response.status).toBe(302);
        expect(response.headers.get('Location')).toBe('/en/');
        expect(response.headers.get('X-Remix-Reload-Document')).toBe('true');
      }
    });
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });

  it('preserves the API permission rejection', async () => {
    const { context } = scope('denied');
    await withRequestScope(context, async () => {
      await expect(dashboardData()).rejects.toMatchObject({ status: 403 });
    });
  });

  it('uses an explicit English preference before reading private dashboard data', async () => {
    const { context, fetchApi } = scope('member', 'ja', 'en');
    await withRequestScope(context, async () => {
      try { await dashboardLoader(); throw new Error('Expected preference redirect'); }
      catch (error) {
        expect(error).toBeInstanceOf(Response);
        expect((error as Response).headers.get('Location')).toBe('/en/videos');
      }
    });
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });

  it.each([['ja', '/videos'], ['en', '/en/videos']] as const)('redirects authenticated %s home without loading private aggregates', async (locale, target) => {
    const { context, fetchApi } = scope('member', locale);
    try { await withRequestScope(context, dashboardLoader); throw new Error('Expected home redirect'); }
    catch (error) {
      expect(error).toBeInstanceOf(Response);
      expect((error as Response).status).toBe(302);
      expect((error as Response).headers.get('Location')).toBe(target);
    }
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });

  it('preserves video filters and the upload action through the server home redirect', async () => {
    const { context } = scope('member', 'en', undefined, '?q=matrix&tags=2&upload=true');
    await expect(withRequestScope(context, dashboardLoader)).rejects.toMatchObject({ status: 302 });
    try { await withRequestScope(context, dashboardLoader); }
    catch (error) { expect((error as Response).headers.get('Location')).toBe('/en/videos?q=matrix&tags=2&upload=true'); }
  });

  it('does not expose an unavailable API response after valid authentication', async () => {
    const { context, fetchApi } = scope('member');
    fetchApi.mockImplementation(request => new URL(request.url).pathname === '/api/auth/get-session'
      ? api.fetch(request) : Promise.resolve(new Response('private upstream details', { status: 500 })));
    await withRequestScope(context, async () => {
      try { await dashboardData(); throw new Error('Expected API failure'); }
      catch (error) {
        expect(error).toBeInstanceOf(Response);
        expect((error as Response).status).toBe(503);
        expect(await (error as Response).text()).toBe('');
      }
    });
  });
});

it('creates independent server translation functions without a browser provider', async () => {
  const [en, ja] = await Promise.all([serverTranslations('en'), serverTranslations('ja')]);
  expect(en('home.stats.totalVideos')).toBe('Total Videos');
  expect(ja('home.stats.totalVideos')).toBe('総動画数');
  expect(en('home.actions.library.descriptionLong', { count: 2 })).toContain('2');
});
