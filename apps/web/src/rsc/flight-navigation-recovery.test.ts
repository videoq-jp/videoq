import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFlightRecoveryFetch } from './flight-navigation-recovery';
import { SESSION_CHANGING_EVENT, SESSION_CHECK_EVENT } from '../lib/session-events';

const controllers: ReturnType<typeof createFlightRecoveryFetch>[] = [];
afterEach(() => { controllers.splice(0).forEach(controller => controller.dispose()); document.body.innerHTML = ''; vi.restoreAllMocks(); });
function setup(send = vi.fn<(request: Request) => Promise<Response>>()) {
  const reload = vi.fn();
  const controller = createFlightRecoveryFetch({ fetch: send, reload, origin: location.origin });
  controllers.push(controller);
  return { controller, send, reload };
}
const read = (signal?: AbortSignal, path = '/videos.rsc') => new Request(new URL(path, location.origin), { signal });
const notice = () => document.getElementById('videoq-flight-recovery');

describe('manual Flight recovery', () => {
  it.each([200, 404, 500])('cancels non-Flight %i without decoding, replaying, or automatically reloading', async status => {
    const cancelled = vi.fn();
    const body = new ReadableStream({ cancel: cancelled });
    const { controller, send, reload } = setup();
    send.mockResolvedValue(new Response(body, { status, headers: { 'Content-Type': 'text/html' } }));
    await expect(controller.fetch(read())).rejects.toThrow('The page could not be updated.');
    expect(cancelled).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledOnce();
    expect(notice()?.textContent).toContain('未送信の入力');
    expect(reload).not.toHaveBeenCalled();
    const button = notice()!.querySelector('button')!;
    button.click(); button.click();
    expect(reload).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledOnce();
    window.dispatchEvent(new Event(SESSION_CHECK_EVENT));
    send.mockResolvedValueOnce(new Response('later failure', { status: 404 }));
    await expect(controller.fetch(read())).rejects.toThrow();
    button.click();
    expect(notice()).toBeNull(); expect(reload).toHaveBeenCalledOnce();
  });

  it.each([200, 401, 403, 404])('preserves valid Flight %i and its version contract', async status => {
    const response = new Response('Flight', { status, headers: { 'Content-Type': 'text/x-component; charset=utf-8', 'X-VideoQ-Release': 'worker-version' } });
    const { controller, send, reload } = setup(); send.mockResolvedValue(response);
    expect(await controller.fetch(read())).toBe(response);
    expect(notice()).toBeNull(); expect(reload).not.toHaveBeenCalled();
    expect(await response.text()).toBe('Flight');
  });

  it.each([401, 403])('does not turn non-Flight authorization %i into recovery', async status => {
    const response = new Response('Denied', { status });
    const { controller, send } = setup(); send.mockResolvedValue(response);
    expect(await controller.fetch(read())).toBe(response); expect(notice()).toBeNull();
  });

  it('preserves Router document reload responses without implementing a second version comparison', async () => {
    const response = new Response(null, { status: 204, headers: { 'X-Remix-Reload-Document': 'true' } });
    const { controller, send } = setup(); send.mockResolvedValue(response);
    expect(await controller.fetch(read())).toBe(response); expect(notice()).toBeNull();
  });

  it('leaves mutations, API reads, manifests and other origins on the original transport', async () => {
    const { controller, send, reload } = setup();
    const requests = [new Request(new URL('/videos.rsc', location.origin), { method: 'POST', body: 'question' }), read(undefined, '/api/trpc/qa.get'), read(undefined, '/__manifest'), new Request('https://other.example/videos.rsc')];
    for (const request of requests) {
      const response = new Response('unchanged', { status: 404 }); send.mockResolvedValueOnce(response);
      expect(await controller.fetch(request)).toBe(response);
    }
    expect(send).toHaveBeenCalledTimes(requests.length); expect(notice()).toBeNull(); expect(reload).not.toHaveBeenCalled();
  });

  it('does not display a notice after abort, and removes an existing notice on later abort', async () => {
    const abort = new AbortController();
    const { controller, send, reload } = setup();
    let finish!: (response: Response) => void; send.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const pending = expect(controller.fetch(read(abort.signal))).rejects.toThrow();
    abort.abort(); finish(new Response('old', { status: 404 })); await pending;
    expect(notice()).toBeNull();
    const next = new AbortController(); send.mockResolvedValueOnce(new Response('old', { status: 404 }));
    await expect(controller.fetch(read(next.signal))).rejects.toThrow();
    const button = notice()!.querySelector('button')!; next.abort(); button.click();
    expect(notice()).toBeNull(); expect(reload).not.toHaveBeenCalled();
  });

  it('rejects an initially aborted read without starting a request', async () => {
    const abort = new AbortController(); abort.abort(); const { controller, send } = setup();
    await expect(controller.fetch(read(abort.signal))).rejects.toMatchObject({ name: 'AbortError' });
    expect(send).not.toHaveBeenCalled(); expect(notice()).toBeNull();
  });

  it('deduplicates background failures and invalidates owner A-B-A completions without touching pending writes', async () => {
    const { controller, send, reload } = setup();
    const write = new Request(new URL('/api/trpc/qa.ask', location.origin), { method: 'POST', body: 'private draft' });
    let finishWrite!: (response: Response) => void;
    send.mockReturnValueOnce(new Promise(resolve => { finishWrite = resolve; }));
    const pendingWrite = controller.fetch(write);
    let finishOld!: (response: Response) => void;
    send.mockReturnValueOnce(new Promise(resolve => { finishOld = resolve; }));
    const pendingRead = expect(controller.fetch(read())).rejects.toThrow();
    window.dispatchEvent(new Event(SESSION_CHANGING_EVENT)); window.dispatchEvent(new Event(SESSION_CHECK_EVENT));
    window.dispatchEvent(new Event(SESSION_CHANGING_EVENT)); window.dispatchEvent(new Event(SESSION_CHECK_EVENT));
    finishOld(new Response('old owner response', { status: 404 })); await pendingRead;
    expect(notice()).toBeNull();
    send.mockResolvedValueOnce(new Response('background one', { status: 404 })).mockResolvedValueOnce(new Response('background two', { status: 404 }));
    await Promise.all([expect(controller.fetch(read())).rejects.toThrow(), expect(controller.fetch(read())).rejects.toThrow()]);
    expect(document.querySelectorAll('#videoq-flight-recovery')).toHaveLength(1);
    expect(document.body.textContent).not.toContain('private draft'); expect(document.body.textContent).not.toContain('old owner response');
    const button = notice()!.querySelector('button')!;
    window.dispatchEvent(new StorageEvent('storage', { key: 'better-auth.message' })); button.click();
    expect(notice()).toBeNull(); expect(reload).not.toHaveBeenCalled();
    const completed = new Response('write accepted'); finishWrite(completed);
    expect(await pendingWrite).toBe(completed); expect(send).toHaveBeenCalledTimes(4);
    expect(send.mock.calls.filter(([request]) => request.method === 'POST')).toHaveLength(1);
  });

  it('does not persist drafts or depend on browser storage for recovery', async () => {
    const local = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('disabled'); });
    const { controller, send, reload } = setup(); send.mockResolvedValueOnce(new Response('private payload', { status: 404 }));
    await expect(controller.fetch(read())).rejects.toThrow();
    expect(local).not.toHaveBeenCalled(); expect(reload).not.toHaveBeenCalled();
    notice()!.querySelector('button')!.click(); expect(reload).toHaveBeenCalledOnce();
  });

  it('uses neutral English copy and clears a departing document without carrying requests to its replacement', async () => {
    history.replaceState(null, '', '/en/videos');
    try {
      const { controller, send, reload } = setup();
      send.mockResolvedValueOnce(new Response('old private response', { status: 404 }));
      await expect(controller.fetch(read())).rejects.toThrow();
      expect(notice()?.textContent).toContain('Unsent input may be lost');
      const button = notice()!.querySelector('button')!;
      window.dispatchEvent(new Event('pagehide')); button.click();
      expect(notice()).toBeNull(); expect(reload).not.toHaveBeenCalled();
      controller.dispose();
      // A new document starts with fresh authorization transport, not old work.
      const replacement = setup();
      const denied = new Response('Unauthorized', { status: 401 });
      replacement.send.mockResolvedValueOnce(denied);
      expect(await replacement.controller.fetch(read())).toBe(denied);
      expect(replacement.send).toHaveBeenCalledOnce();
      expect(send).toHaveBeenCalledOnce(); expect(notice()).toBeNull();
    } finally { history.replaceState(null, '', '/'); }
  });

  it('does not hide transport aborts or display a notice when body cancellation completes after owner change', async () => {
    const { controller, send } = setup();
    send.mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'));
    await expect(controller.fetch(read())).rejects.toMatchObject({ name: 'AbortError' });
    expect(notice()).toBeNull();
    let finishCancel!: () => void;
    const body = new ReadableStream({ cancel: () => new Promise<void>(resolve => { finishCancel = resolve; }) });
    send.mockResolvedValueOnce(new Response(body, { status: 404 }));
    const pending = expect(controller.fetch(read())).rejects.toThrow();
    await vi.waitFor(() => expect(finishCancel).toBeTypeOf('function'));
    window.dispatchEvent(new Event(SESSION_CHANGING_EVENT)); finishCancel(); await pending;
    expect(notice()).toBeNull(); expect(send).toHaveBeenCalledTimes(2);
  });
});
