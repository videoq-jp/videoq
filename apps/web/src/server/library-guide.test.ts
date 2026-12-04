import { describe, expect, it, vi } from 'vitest';
import api from '../../scripts/fixtures/rsc-api.mjs';
import { createRequestScope, withRequestScope } from './request-scope.server';
import { libraryGuideData } from './library-guide.server';

function setup() {
  const fetchApi = vi.fn((request: Request) => api.fetch(request));
  const scope = createRequestScope(new Request('https://web.example.test/videos?q=missing&tags=3&page=4', {
    headers: { Cookie: 'better-auth.session_token=member' },
  }), { apiOrigin: 'https://api.example.test', fetchApi, release: 'guide-test', environment: 'test' });
  return { scope, fetchApi };
}
describe('server library guide', () => {
  it('uses account-wide progress and own-course history independently of video-list filters', async () => {
    const { scope, fetchApi } = setup();
    const result = await withRequestScope(scope, libraryGuideData);
    expect(result.guide.currentKey).toBe('ask');
    expect(result.guide.done.transcribe).toBe(true);
    const paths = fetchApi.mock.calls.map(([request]) => new URL(request.url).pathname);
    const procedures = paths.filter(path => path.startsWith('/api/trpc/')).flatMap(path => path.slice('/api/trpc/'.length).split(','));
    expect(procedures.sort()).toEqual(['chat.history', 'courses.list', 'videos.statusCounts']);
  });
  it('does not count membership as owning a course or fetch member-course history', async () => {
    const { scope, fetchApi } = setup();
    fetchApi.mockImplementation(async request => {
      const response = await api.fetch(request);
      const url = new URL(request.url);
      if (!url.pathname.startsWith('/api/trpc/')) return response;
      const output = await response.json();
      const names = url.pathname.slice('/api/trpc/'.length).split(',');
      names.forEach((name, index) => { if (name === 'courses.list') output[index].result.data.data.forEach((course: { access_role: string }) => { course.access_role = 'member'; }); });
      return Response.json(output);
    });
    const result = await withRequestScope(scope, libraryGuideData);
    expect(result.ownedCourse).toBeNull();
    expect(result.guide.currentKey).toBe('course');
    expect(fetchApi.mock.calls.every(([request]) => !request.url.includes('chat.history'))).toBe(true);
  });
});
