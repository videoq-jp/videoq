import { describe, expect, it, vi } from 'vitest';
import api from '../../scripts/fixtures/rsc-api.mjs';
import { createRequestScope, withRequestScope } from './request-scope.server';
import { accountData } from './account.server';
import { courseListData, courseListLoader, coursePageData } from './course-list.server';

function setup(identity = 'member', locale = 'en', result: 'ok' | 'empty' | number = 'ok') {
  const fetchApi = vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/trpc/')) return api.fetch(request);
    const response = await api.fetch(request);
    const output = await response.json();
    const inputs = JSON.parse(url.searchParams.get('input')!);
    url.pathname.slice('/api/trpc/'.length).split(',').forEach((name, index) => {
      if (name !== 'courses.list') return;
      output[index] = typeof result === 'number'
        ? { error: { message: 'private course failure', code: -32603, data: { httpStatus: result } } }
        : { result: { data: { data: result === 'empty' ? [] : [
          { id: 1, name: `${identity} owned`, description: '', display_order: 0, created_at: '2026-01-01', video_count: 2, access_role: 'owner' },
          { id: 2, name: `${identity} joined`, description: '', display_order: 1, created_at: '2026-01-01', video_count: 3, access_role: 'member' },
        ], meta: { offset: inputs[index].cursor ?? 0, limit: 24, total: 50 } } } };
    });
    return Response.json(output);
  });
  const scope = createRequestScope(new Request(`https://web.test/${locale === 'en' ? 'en/' : ''}videos/courses`, { headers: { Cookie: `better-auth.session_token=${identity}` } }), {
    apiOrigin: 'https://api.test', fetchApi, release: 'test', environment: 'test',
  });
  return { scope, fetchApi };
}

describe('server course list preparation', () => {
  it('shares one session and initial batch and keeps full records out of loader metadata', async () => {
    const { scope, fetchApi } = setup();
    await withRequestScope(scope, async () => {
      const [model, again, account] = await Promise.all([courseListData(), courseListData(), accountData()]);
      expect(model).toBe(again); expect(model.account).toBe(account);
      expect(model.ownedCourses.map(course => course.id)).toEqual([1]);
      expect(model.joinedCourses.map(course => course.id)).toEqual([2]);
      expect(model.hasNext).toBe(true);
      expect(await courseListLoader()).toEqual({ title: 'Courses | VideoQ' });
    });
    const urls = fetchApi.mock.calls.map(([request]) => new URL(request.url));
    expect(urls.filter(url => url.pathname === '/api/auth/get-session')).toHaveLength(1);
    const batches = urls.filter(url => url.pathname.startsWith('/api/trpc/'));
    expect(batches).toHaveLength(1);
    const names = batches[0].pathname.slice('/api/trpc/'.length).split(',');
    expect(names.toSorted()).toEqual(['account.me', 'courses.list']);
    expect(JSON.parse(batches[0].searchParams.get('input')!)[names.indexOf('courses.list')]).toEqual({ limit: 24, cursor: 0 });
  });

  it('isolates concurrent identities and languages', async () => {
    const entries = [setup('admin', 'ja'), setup('member', 'en')];
    const models = await Promise.all(entries.map(({ scope }) => withRequestScope(scope, courseListData)));
    expect(models.map(model => model.courses[0].name)).toEqual(['admin owned', 'member owned']);
    expect(models.map(model => model.account.id)).toEqual(['admin', 'member']);
    entries.forEach(({ fetchApi }, index) => expect(fetchApi.mock.calls.every(([request]) => request.headers.get('Accept-Language') === (index === 0 ? 'ja' : 'en'))).toBe(true));
  });

  it('does not continue after an empty API page even if the reported total is stale', async () => {
    const { scope } = setup('member', 'en', 'empty');
    const model = await withRequestScope(scope, courseListData);
    expect(model.courses).toEqual([]); expect(model.hasNext).toBe(false); expect(model.unavailable).toBe(false);
  });

  it('distinguishes an outage from an empty course list and retains safe HTTP 503 metadata', async () => {
    const { scope } = setup('member', 'en', 500);
    await withRequestScope(scope, async () => {
      expect(await courseListData()).toMatchObject({ unavailable: true, hasNext: false });
      const result = await courseListLoader();
      expect(result).toMatchObject({ data: { title: 'Courses | VideoQ' }, init: { status: 503 } });
      expect(JSON.stringify(result)).not.toContain('private course failure');
    });
  });

  it.each([401, 403])('preserves API admission status %s', async status => {
    const { scope } = setup('member', 'en', status);
    await expect(withRequestScope(scope, courseListData)).rejects.toMatchObject({ status });
  });

  it('fetches exactly the requested next page with the verified owner and API cursor', async () => {
    const { scope, fetchApi } = setup('admin', 'ja');
    const page = await withRequestScope(scope, () => coursePageData(2));
    expect(page).toMatchObject({ subject: 'admin', page: 2, hasNext: true });
    expect(page.ownedCourses.map(course => course.id)).toEqual([1]);
    expect(page.joinedCourses.map(course => course.id)).toEqual([2]);
    const call = fetchApi.mock.calls.map(([request]) => new URL(request.url)).find(url => url.pathname.endsWith('/courses.list'))!;
    expect(JSON.parse(call.searchParams.get('input')!)['0']).toEqual({ limit: 24, cursor: 24 });
    expect(fetchApi.mock.calls).toHaveLength(2);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER])('rejects invalid or overflowing page %s before network access', async page => {
    const { scope, fetchApi } = setup();
    await expect(withRequestScope(scope, () => coursePageData(page))).rejects.toMatchObject({ status: 400 });
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('does not turn a failed appended page into a successful end of the list', async () => {
    const { scope } = setup('member', 'en', 500);
    await expect(withRequestScope(scope, () => coursePageData(2))).rejects.toMatchObject({ status: 503 });
  });

  it('cleans internal page controls from an expired-session login return URL', async () => {
    const { scope, fetchApi } = setup('expired');
    const pageScope = createRequestScope(new Request('https://web.test/en/videos/courses/_page?page=2&_append=internal&_routes=resource&source=menu', { headers: { Cookie: 'better-auth.session_token=expired' } }), scope.runtime);
    try { await withRequestScope(pageScope, () => coursePageData(2)); throw new Error('Expected login redirect'); }
    catch (error) {
      expect(error).toBeInstanceOf(Response);
      expect((error as Response).headers.get('Location')).toBe('/en/login?next=%2Fen%2Fvideos%2Fcourses%3Fsource%3Dmenu');
    }
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });

  it('canonicalizes before querying and preserves the query in the redirect', async () => {
    const { scope, fetchApi } = setup();
    const variant = createRequestScope(new Request('https://web.test/en/VIDEOS/COURSES?source=menu'), scope.runtime);
    try { await withRequestScope(variant, courseListData); throw new Error('Expected canonical redirect'); }
    catch (error) {
      expect(error).toBeInstanceOf(Response);
      expect((error as Response).headers.get('Location')).toBe('/en/videos/courses?source=menu');
      expect((error as Response).headers.get('X-Remix-Reload-Document')).toBe('true');
    }
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('rejects unknown locale prefixes before making API requests', async () => {
    const { scope, fetchApi } = setup();
    const unknown = createRequestScope(new Request('https://web.test/fr/videos/courses'), scope.runtime);
    await expect(withRequestScope(unknown, courseListData)).rejects.toMatchObject({ status: 404 });
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it.each(['expired', 'unavailable'])('stops before course queries when authentication is %s', async identity => {
    const { scope, fetchApi } = setup(identity);
    await expect(withRequestScope(scope, courseListData)).rejects.toMatchObject({ status: identity === 'expired' ? 302 : 503 });
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });
});
