import { afterEach, expect, it, vi } from 'vitest';
import { exitCourse } from './course-exit-mutation';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
afterEach(() => { vi.unstubAllGlobals(); });
it.each([
  { action: 'delete' as const, method: 'courses.delete', payload: { id: 42 } },
  { action: 'leave' as const, method: 'courseMemberships.leave', payload: { courseId: 42 } },
])('uses existing $method once with only its required ID', async ({ action, method, payload }) => {
  const fetcher = vi.fn(async () => Response.json([{ result: { data: null } }])); vi.stubGlobal('fetch', fetcher);
  await exitCourse(42, action, 'en', new AbortController().signal);
  expect(fetcher).toHaveBeenCalledTimes(1); const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toContain(`/trpc/${method}`); expect(init.method).toBe('POST'); expect(init.credentials).toBe('include');
  expect(new Headers(init.headers).get('Accept-Language')).toBe('en'); expect(JSON.parse(init.body as string)['0']).toEqual(payload);
});
it.each([[401, 401], [403, 403], [200, 401], [207, 403]])('notifies one root check for HTTP %s / procedure %s denial', async (http, status) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json([{ error: { message: 'Denied', code: -32001, data: { code: status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', httpStatus: status } } }], { status: http })));
  const check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
  try { await expect(exitCourse(42, 'delete', 'ja', new AbortController().signal)).rejects.toThrow('Denied'); expect(check).toHaveBeenCalledTimes(1); }
  finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
});
it('never retries a failed write or exposes an HTML diagnostic', async () => {
  const fetcher = vi.fn(async () => new Response('<html>private diagnostic</html>', { status: 503, headers: { 'Content-Type': 'text/html' } })); vi.stubGlobal('fetch', fetcher);
  await expect(exitCourse(42, 'leave', 'ja', new AbortController().signal)).rejects.toThrow('Course update unavailable'); expect(fetcher).toHaveBeenCalledTimes(1);
});
it('carries cancellation to the actual fetch', async () => {
  let signal: AbortSignal | null | undefined; vi.stubGlobal('fetch', vi.fn(async (_url, init: RequestInit) => { signal = init.signal; throw new DOMException('Aborted', 'AbortError'); }));
  const controller = new AbortController(); controller.abort(); await expect(exitCourse(42, 'delete', 'en', controller.signal)).rejects.toThrow(); expect(signal?.aborted).toBe(true);
});
