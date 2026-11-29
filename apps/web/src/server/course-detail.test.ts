import { describe, expect, it, vi } from 'vitest';
import type { Course } from '@videoq/trpc';
import api from '../../scripts/fixtures/rsc-api.mjs';
import { createRequestScope, withRequestScope } from './request-scope.server';
import { accountData } from './account.server';
import { courseDetailData, courseDetailLoader, courseVideoData } from './course-detail.server';

function setup({ identity = 'member', locale = 'en', path, role = 'owner', status, accountStatus, returnedId = 42, videos = [] }: {
  identity?: string; locale?: 'ja' | 'en'; path?: string; role?: Course['access_role']; status?: number; accountStatus?: number; returnedId?: number; videos?: Course['videos'];
} = {}) {
  const course = { id: returnedId, name: `${identity} private course`, description: 'Private description', display_order: 0, created_at: '2026-01-01', video_count: videos.length, access_role: role, videos, share_slug: 'private-share-token' } satisfies Course;
  const failure = (httpStatus: number) => ({ error: { message: 'private upstream diagnostic', code: -32603, data: { httpStatus } } });
  const fetchApi = vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    const response = await api.fetch(request);
    if (!url.pathname.startsWith('/api/trpc/')) return response;
    const output = await response.json();
    url.pathname.slice('/api/trpc/'.length).split(',').forEach((name, index) => {
      if (name === 'courses.get') output[index] = status ? failure(status) : { result: { data: course } };
      if (name === 'account.me' && accountStatus) output[index] = failure(accountStatus);
    });
    return Response.json(output);
  });
  const scope = createRequestScope(new Request(`https://web.test${path ?? `${locale === 'en' ? '/en' : ''}/videos/courses/42`}`, { headers: { Cookie: `better-auth.session_token=${identity}` } }), {
    apiOrigin: 'https://api.test', fetchApi, release: 'test', environment: 'test',
  });
  return { scope, fetchApi, course };
}

async function redirectOf(read: () => Promise<unknown>) {
  try { await read(); throw new Error('Expected document redirect'); }
  catch (error) {
    expect(error).toBeInstanceOf(Response);
    const response = error as Response;
    expect(response.status).toBe(302);
    expect(response.headers.get('X-Remix-Reload-Document')).toBe('true');
    return response.headers.get('Location');
  }
}

describe('server course detail preparation', () => {
  it('shares the session, account and course within one request and exposes only title metadata', async () => {
    const { scope, fetchApi, course } = setup();
    await withRequestScope(scope, async () => {
      const [model, again, account] = await Promise.all([courseDetailData(), courseDetailData(), accountData()]);
      expect(model).toBe(again); expect(model.subject).toBe(account.id);
      expect(model).toMatchObject({ id: 42, subject: 'member', course, unavailable: false, canManage: true, initialVideo: null });
      const metadata = await courseDetailLoader();
      expect(metadata).toEqual({ title: 'member private course | VideoQ' });
      expect(JSON.stringify(metadata)).not.toContain('private-share-token');
      expect(JSON.stringify(metadata)).not.toContain('Private description');
    });
    const urls = fetchApi.mock.calls.map(([request]) => new URL(request.url));
    expect(urls.filter(url => url.pathname === '/api/auth/get-session')).toHaveLength(1);
    const batches = urls.filter(url => url.pathname.startsWith('/api/trpc/'));
    expect(batches).toHaveLength(1);
    const names = batches[0].pathname.slice('/api/trpc/'.length).split(',');
    expect(names.toSorted()).toEqual(['account.me', 'courses.get']);
    expect(JSON.parse(batches[0].searchParams.get('input')!)[names.indexOf('courses.get')]).toEqual({ id: 42 });
  });

  it('preserves API video order and chooses the original first video', async () => {
    const videos = [9, 2].map((id, order) => ({ id, order, title: `Video ${id}`, description: '', file: '/media.webm', source_type: 'uploaded' as const, status: 'completed' as const, uploaded_at: '2026-01-01' }));
    const { scope } = setup({ videos });
    const model = await withRequestScope(scope, courseDetailData);
    expect(model.course?.videos?.map(video => video.id)).toEqual([9, 2]);
    expect(model.initialVideo).toBe(model.course?.videos?.[0]);
  });

  it('reads fresh data for another request from the same user', async () => {
    const { scope, course, fetchApi } = setup();
    const first = await withRequestScope(scope, courseDetailData);
    course.name = 'Renamed course';
    const fresh = createRequestScope(scope.request.clone(), scope.runtime);
    const second = await withRequestScope(fresh, courseDetailData);
    expect(first.course?.name).toBe('member private course');
    expect(second.course?.name).toBe('Renamed course');
    expect(second).not.toBe(first);
    expect(fetchApi.mock.calls.filter(([request]) => new URL(request.url).pathname.includes('courses.get'))).toHaveLength(2);
  });

  it('isolates concurrent identities and request languages', async () => {
    const entries = [setup({ identity: 'admin', locale: 'ja' }), setup({ identity: 'member', locale: 'en', role: 'member' })];
    const models = await Promise.all(entries.map(({ scope }) => withRequestScope(scope, courseDetailData)));
    expect(models.map(model => model.course?.name)).toEqual(['admin private course', 'member private course']);
    expect(models.map(model => model.subject)).toEqual(['admin', 'member']);
    expect(models.map(model => model.canManage)).toEqual([true, false]);
    entries.forEach(({ fetchApi }, index) => expect(fetchApi.mock.calls.every(([request]) => request.headers.get('Accept-Language') === (index === 0 ? 'ja' : 'en'))).toBe(true));
  });

  it.each([401, 403, 404, 410])('preserves course API status %s instead of presenting an empty or successful course', async status => {
    const { scope } = setup({ status });
    await expect(withRequestScope(scope, courseDetailData)).rejects.toMatchObject({ status });
  });

  it.each(['ja', 'en'] as const)('keeps an outage distinct from empty content with sanitized 503 metadata: %s', async locale => {
    const { scope } = setup({ locale, status: 500 });
    await withRequestScope(scope, async () => {
      expect(await courseDetailData()).toMatchObject({ unavailable: true, course: null, initialVideo: null, canManage: false });
      const metadata = await courseDetailLoader();
      expect(metadata).toMatchObject({ data: { title: locale === 'ja' ? '講座 | VideoQ' : 'Courses | VideoQ' }, init: { status: 503 } });
      expect(JSON.stringify(metadata)).not.toContain('private upstream diagnostic');
    });
  });

  it('does not fetch an unrelated account profile for the fullscreen viewer', async () => {
    const { scope, fetchApi } = setup({ accountStatus: 403 });
    expect(await withRequestScope(scope, courseDetailData)).toMatchObject({ subject: 'member', unavailable: false });
    expect(fetchApi.mock.calls.some(([request]) => new URL(request.url).pathname.includes('account.me'))).toBe(false);
  });

  it('rejects an upstream record for another resource', async () => {
    const { scope } = setup({ returnedId: 43 });
    await expect(withRequestScope(scope, courseDetailData)).rejects.toMatchObject({ status: 503 });
  });

  it.each(['0', '-1', '1.5', '1e2', '9007199254740992', '%34%32', '42%2F43', '_page'])('rejects invalid resource segment %s before API access', async id => {
    const { scope, fetchApi } = setup({ path: `/en/videos/courses/${id}` });
    await expect(withRequestScope(scope, courseDetailData)).rejects.toMatchObject({ status: 404 });
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it.each(['/fr/videos/courses/42', '/videos/42', '/videos/courses/42/extra'])('rejects another route %s before API access', async path => {
    const { scope, fetchApi } = setup({ path });
    await expect(withRequestScope(scope, courseDetailData)).rejects.toMatchObject({ status: 404 });
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it.each(['/en/VIDEOS/COURSES/00042', '/en/videos/courses/00042'])('canonicalizes %s without reading private data', async path => {
    const { scope, fetchApi } = setup({ path: `${path}?source=menu` });
    expect(await redirectOf(() => withRequestScope(scope, courseDetailData))).toBe('/en/videos/courses/42?source=menu');
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('redirects an expired Flight session to the localized document without internal route controls', async () => {
    const { scope, fetchApi } = setup({ identity: 'expired', path: '/en/videos/courses/42.rsc?_routes=detail&source=menu' });
    expect(await redirectOf(() => withRequestScope(scope, courseDetailData))).toBe('/en/login?next=%2Fen%2Fvideos%2Fcourses%2F42%3Fsource%3Dmenu');
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });

  it('stops before course/account queries when authentication is unavailable', async () => {
    const { scope, fetchApi } = setup({ identity: 'unavailable' });
    await expect(withRequestScope(scope, courseDetailData)).rejects.toMatchObject({ status: 503 });
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });
});

describe('authorized course video selection', () => {
  const videos = [7, 2].map((id, order) => ({ id, order, title: `Video ${id}`, description: 'Selected description', file: '/media.webm', source_type: 'uploaded' as const, status: 'completed' as const, uploaded_at: '2026-01-01' }));
  it('shares the course read and selects only the requested membership', async () => {
    const { scope, fetchApi } = setup({ videos, path: '/en/videos/courses/42/_selection?_video=2' });
    await withRequestScope(scope, async () => {
      const [initial, selected] = await Promise.all([courseDetailData(), courseVideoData(2)]);
      expect(selected).toMatchObject({ subject: 'member', courseId: 42, video: { id: 2 }, courseDescription: 'Private description' });
      expect(selected.video).toBe(initial.course?.videos?.[1]);
    });
    expect(fetchApi.mock.calls.filter(([request]) => new URL(request.url).pathname.includes('courses.get'))).toHaveLength(1);
    expect(fetchApi.mock.calls.some(([request]) => new URL(request.url).pathname.includes('account.me'))).toBe(false);
  });
  it('does not fetch an unrelated video when it is not in the course', async () => {
    const { scope, fetchApi } = setup({ videos });
    await expect(withRequestScope(scope, () => courseVideoData(99))).rejects.toMatchObject({ status: 404 });
    expect(fetchApi.mock.calls.some(([request]) => new URL(request.url).pathname.includes('videos.get'))).toBe(false);
  });
  it.each([0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])('rejects invalid selection %s before the network', async id => {
    const { scope, fetchApi } = setup({ videos });
    await expect(withRequestScope(scope, () => courseVideoData(id))).rejects.toMatchObject({ status: 400 });
    expect(fetchApi).not.toHaveBeenCalled();
  });
  it('preserves a course outage and cannot turn it into an absent selected video', async () => {
    const { scope } = setup({ videos, status: 500 });
    await expect(withRequestScope(scope, () => courseVideoData(2))).rejects.toMatchObject({ status: 503 });
  });
  it('cleans internal selection controls from an expired-session return URL', async () => {
    const { scope } = setup({ identity: 'expired', path: '/en/videos/courses/42/_selection.rsc?_routes=resource&_view=private&_request=old&_video=2&source=menu' });
    expect(await redirectOf(() => withRequestScope(scope, () => courseVideoData(2)))).toBe('/en/login?next=%2Fen%2Fvideos%2Fcourses%2F42%3Fsource%3Dmenu');
  });
});
