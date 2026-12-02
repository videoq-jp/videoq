import { afterEach, describe, expect, it, vi } from 'vitest';
import { reorderCourseIds } from './course-order-mutation';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
afterEach(() => { vi.unstubAllGlobals(); });
describe('interaction-only course ordering transport', () => {
  it('posts the existing typed mutation once with credentials and the current locale', async () => {
    const transport = vi.fn(async () => Response.json([{ result: { data: { courseIds: [2, 1] } } }]));
    vi.stubGlobal('fetch', transport);
    await reorderCourseIds([2, 1], 'ja', new AbortController().signal);
    expect(transport).toHaveBeenCalledTimes(1);
    const [input, init] = transport.mock.calls[0] as unknown as [RequestInfo | URL, RequestInit];
    expect(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).toContain('/trpc/courses.reorder');
    expect(init.method).toBe('POST'); expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('Accept-Language')).toBe('ja');
    expect(JSON.parse(init.body as string)['0']).toEqual({ courseIds: [2, 1] });
  });
  it('does not retry a write or expose an HTML diagnostic response', async () => {
    const transport = vi.fn(async () => new Response('<html>private upstream diagnostic</html>', { status: 503, headers: { 'Content-Type': 'text/html' } }));
    vi.stubGlobal('fetch', transport);
    await expect(reorderCourseIds([2, 1], 'en', new AbortController().signal)).rejects.toThrow('Course ordering unavailable');
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it('requests one root session check when both HTTP and procedure reject the session', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([{ error: { message: 'Unauthorized', code: -32001, data: { code: 'UNAUTHORIZED', httpStatus: 401 } } }], { status: 401 })));
    const checked = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, checked);
    try {
      await expect(reorderCourseIds([2, 1], 'en', new AbortController().signal)).rejects.toThrow();
      expect(checked).toHaveBeenCalledTimes(1);
    } finally { window.removeEventListener(SESSION_CHECK_EVENT, checked); }
  });
  it('carries cancellation to the real fetch signal', async () => {
    let signal: AbortSignal | null | undefined;
    vi.stubGlobal('fetch', vi.fn(async (_input, init: RequestInit) => { signal = init.signal; throw new DOMException('Aborted', 'AbortError'); }));
    const controller = new AbortController(); controller.abort();
    await expect(reorderCourseIds([2, 1], 'en', controller.signal)).rejects.toThrow();
    expect(signal?.aborted).toBe(true);
  });
});
