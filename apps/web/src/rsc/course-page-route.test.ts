import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequestScope, withRequestScope } from '../server/request-scope.server';
import { loader } from './course-page-route';
const pageData = vi.hoisted(() => vi.fn());
vi.mock('../server/course-list.server', () => ({ coursePageData: pageData }));
vi.mock('../server/translations.server', () => ({ serverTranslations: async () => (key: string) => key }));
const base = '10000000-0000-4000-8000-000000000001';
function read(path: string) {
  const scope = createRequestScope(new Request(`https://web.test${path}`), { apiOrigin: 'https://api.test', release: 'test', environment: 'test', fetchApi: vi.fn() });
  return withRequestScope(scope, loader);
}
beforeEach(() => { pageData.mockReset(); });
describe('isolated prepared course page resource', () => {
  it.each(['/videos/courses/_page', '/en/videos/courses/_page'])('returns only prepared owner-scoped rows and pagination metadata: %s', async path => {
    pageData.mockResolvedValue({ subject: 'member', courses: [
      { id: 1, name: 'Owned', description: '', display_order: 0, created_at: '2026-01-01', video_count: 2, access_role: 'owner' },
      { id: 2, name: 'Joined', description: '', display_order: 1, created_at: '2026-01-01', video_count: 1, access_role: 'member' },
    ], hasNext: true });
    const { append } = await read(`${path}?page=2&_append=${base}`);
    expect(pageData).toHaveBeenCalledWith(2);
    expect(append).toMatchObject({ ok: true, base, page: 2, subject: 'member', hasNext: true });
    if (!append.ok) throw new Error('Expected prepared rows');
    expect(append.owned.map(row => row.id)).toEqual([1]); expect(append.joined.map(row => row.id)).toEqual([2]);
    expect(append).not.toHaveProperty('courses'); expect(append).not.toHaveProperty('account');
  });
  it.each(['', '?page=2', `?page=0&_append=${base}`, `?page=2&_append=old`, `?page=2.5&_append=${base}`])('rejects malformed control inputs before querying: %s', async search => {
    await expect(read('/videos/courses/_page' + search)).rejects.toMatchObject({ status: 400 });
    expect(pageData).not.toHaveBeenCalled();
  });
  it('rejects unrelated paths rather than reading a private course page', async () => {
    await expect(read(`/videos/_page?page=2&_append=${base}`)).rejects.toMatchObject({ status: 404 });
    expect(pageData).not.toHaveBeenCalled();
  });
  it('keeps a failed page retryable without serializing upstream diagnostics', async () => {
    pageData.mockRejectedValue(new Error('private upstream diagnostic'));
    expect(await read(`/videos/courses/_page?page=2&_append=${base}`)).toEqual({ append: { ok: false, base, page: 2 } });
  });
  it.each([401, 403, 302])('preserves admission/redirect status %s', async status => {
    const rejection = new Response(null, { status, ...(status === 302 ? { headers: { Location: '/login' } } : {}) });
    pageData.mockRejectedValue(rejection);
    await expect(read(`/videos/courses/_page?page=2&_append=${base}`)).rejects.toBe(rejection);
  });
});
