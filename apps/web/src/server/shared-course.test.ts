import { describe, expect, it, vi } from 'vitest';
import { fixtureCourse } from '../../scripts/performance-fixtures.mjs';
import { createRequestScope, withRequestScope } from './request-scope.server';
import { sharedCourseData, sharedCourseLoader, sharedCourseVideoData } from './shared-course.server';

function setup(options: { path?: string; locale?: 'ja' | 'en'; status?: number; cookie?: string } = {}) {
  const fetchApi = vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    expect(url.pathname).toBe('/api/trpc/courses.shared');
    const { slug } = JSON.parse(url.searchParams.get('input')!)['0'];
    return Response.json([options.status ? { error: { message: 'private diagnostic', code: -32004, data: { httpStatus: options.status } } }
      : { result: { data: { ...fixtureCourse, name: `${slug} ${request.headers.get('Accept-Language')}` } } }]);
  });
  const scope = createRequestScope(new Request(`https://web.test${options.path ?? `${options.locale === 'en' ? '/en' : ''}/share/sample`}`, {
    headers: options.cookie ? { Cookie: options.cookie } : {},
  }), { apiOrigin: 'https://api.test', fetchApi, release: 'test', environment: 'test' });
  return { scope, fetchApi };
}

describe('shared-course Server preparation', () => {
  it('uses one existing shared API read for metadata, initial view and selection, without session/profile reads', async () => {
    const { scope, fetchApi } = setup();
    await withRequestScope(scope, async () => {
      const [first, second, metadata, selection] = await Promise.all([sharedCourseData(), sharedCourseData(), sharedCourseLoader(), sharedCourseVideoData(7)]);
      expect(first).toBe(second); expect(first.slug).toBe('sample');
      expect(first.initialVideo).toBe(first.course.videos?.[0]);
      expect(metadata).toEqual({ title: 'sample ja | VideoQ' });
      expect(Object.keys(metadata)).toEqual(['title']);
      expect(selection).toMatchObject({ slug: 'sample', courseId: 42, video: { id: 7 } });
    });
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });

  it('isolates concurrent public requests, languages and optional credentials', async () => {
    const entries = [setup({ path: '/share/first', cookie: 'better-auth.session_token=first' }), setup({ path: '/en/share/second', locale: 'en' })];
    const models = await Promise.all(entries.map(({ scope }) => withRequestScope(scope, sharedCourseData)));
    expect(models.map(model => model.course.name)).toEqual(['first ja', 'second en']);
    expect(entries[0].fetchApi.mock.calls[0][0].headers.get('Cookie')).toBe('better-auth.session_token=first');
    expect(entries[1].fetchApi.mock.calls[0][0].headers.get('Cookie')).toBeNull();
  });

  it('checks revocation again on the next request rather than caching the shared capability', async () => {
    const options: { status?: number } = {};
    const { scope, fetchApi } = setup(options);
    await withRequestScope(scope, sharedCourseData);
    options.status = 404;
    const next = createRequestScope(scope.request.clone(), scope.runtime);
    await expect(withRequestScope(next, sharedCourseData)).rejects.toMatchObject({ status: 404 });
    expect(fetchApi).toHaveBeenCalledTimes(2);
  });

  it.each([401, 403, 404, 410, 500])('preserves admission errors and sanitizes upstream status %s', async status => {
    const { scope } = setup({ status });
    try { await withRequestScope(scope, sharedCourseData); throw new Error('Expected failure'); }
    catch (error) {
      expect(error).toBeInstanceOf(Response);
      expect((error as Response).status).toBe(status === 500 ? 503 : status);
      expect(await (error as Response).text()).not.toContain('private diagnostic');
    }
  });

  it.each(['/share/', '/share/%ZZ', `/share/${'x'.repeat(256)}`, '/videos/courses/42'])('rejects invalid shared paths before API access: %s', async path => {
    const { scope, fetchApi } = setup({ path });
    await expect(withRequestScope(scope, sharedCourseData)).rejects.toMatchObject({ status: 404 });
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('decodes the route capability once, including selection resource and Flight suffix', async () => {
    const { scope, fetchApi } = setup({ path: '/en/share/a%2Fb/_selection.rsc?_video=7' });
    expect((await withRequestScope(scope, sharedCourseVideoData.bind(null, 7))).slug).toBe('a/b');
    expect(JSON.parse(new URL(fetchApi.mock.calls[0][0].url).searchParams.get('input')!)['0']).toEqual({ slug: 'a/b' });
  });

  it('rejects invalid IDs before fetching and never reads an unshared video', async () => {
    const { scope, fetchApi } = setup();
    for (const id of [0, -1, 1.5, NaN, Infinity]) await expect(withRequestScope(scope, () => sharedCourseVideoData(id))).rejects.toMatchObject({ status: 400 });
    expect(fetchApi).not.toHaveBeenCalled();
    await expect(withRequestScope(scope, () => sharedCourseVideoData(999))).rejects.toMatchObject({ status: 404 });
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });
});
