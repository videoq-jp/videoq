import { afterEach, expect, it, vi } from 'vitest';
import { saveCourseVideos, type CourseVideoMutation } from './course-video-mutation';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
afterEach(() => { vi.unstubAllGlobals(); });
it.each<{ operation: CourseVideoMutation; method: string; payload: object }>([
  { operation: { kind: 'remove', videoId: 2 }, method: 'memberships.removeVideo', payload: { courseId: 42, videoId: 2 } },
  { operation: { kind: 'reorder', videoIds: [2, 1] }, method: 'memberships.reorderVideos', payload: { courseId: 42, videoIds: [2, 1] } },
])('uses the existing protected $method mutation once with only the required IDs', async ({ operation, method, payload }) => {
  const fetcher = vi.fn(async () => Response.json([{ result: { data: null } }])); vi.stubGlobal('fetch', fetcher);
  await saveCourseVideos(42, operation, 'en', new AbortController().signal);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [input, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(input).toContain(`/trpc/${method}`); expect(init.method).toBe('POST'); expect(init.credentials).toBe('include');
  expect(new Headers(init.headers).get('Accept-Language')).toBe('en'); expect(JSON.parse(init.body as string)['0']).toEqual(payload);
});
it('does not retry a failed write or pass through an HTML diagnostic', async () => {
  const fetcher = vi.fn(async () => new Response('<html>private diagnostic</html>', { status: 503, headers: { 'Content-Type': 'text/html' } })); vi.stubGlobal('fetch', fetcher);
  await expect(saveCourseVideos(42, { kind: 'remove', videoId: 2 }, 'ja', new AbortController().signal)).rejects.toThrow('Course video update unavailable');
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it.each([[401, 401], [403, 403], [200, 401], [207, 403]])('requests one root check for HTTP %s and procedure denial %s', async (http, status) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json([{ error: { message: 'Denied', code: -32001, data: { code: status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', httpStatus: status } } }], { status: http })));
  const check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
  try { await expect(saveCourseVideos(42, { kind: 'reorder', videoIds: [2, 1] }, 'ja', new AbortController().signal)).rejects.toThrow(); expect(check).toHaveBeenCalledTimes(1); }
  finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
});
it('preserves cancellation on the real fetch signal', async () => {
  let signal: AbortSignal | null | undefined;
  vi.stubGlobal('fetch', vi.fn(async (_input, init: RequestInit) => { signal = init.signal; throw new DOMException('Aborted', 'AbortError'); }));
  const controller = new AbortController(); controller.abort();
  await expect(saveCourseVideos(42, { kind: 'remove', videoId: 2 }, 'ja', controller.signal)).rejects.toThrow();
  expect(signal?.aborted).toBe(true);
});
