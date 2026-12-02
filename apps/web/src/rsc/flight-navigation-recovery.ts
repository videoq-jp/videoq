import { SESSION_CHANGING_EVENT, SESSION_CHECK_EVENT } from '../lib/session-events';

const noticeId = 'videoq-flight-recovery';

/** Document-lifetime protocol recovery. It never stores application data or retries a request. */
export function createFlightRecoveryFetch({
  fetch: send = (request: Request) => fetch(request),
  reload = () => location.reload(),
  origin = location.origin,
} = {}) {
  let epoch = 0;
  let notice: HTMLElement | undefined;
  let removeAbortListener: (() => void) | undefined;
  let disposed = false;
  let reloading = false;
  const clear = () => {
    removeAbortListener?.();
    removeAbortListener = undefined;
    notice?.remove();
    notice = undefined;
  };
  const invalidate = () => { epoch++; clear(); };
  const storage = (event: StorageEvent) => { if (event.key === 'better-auth.message') invalidate(); };
  window.addEventListener(SESSION_CHANGING_EVENT, invalidate);
  window.addEventListener(SESSION_CHECK_EVENT, invalidate);
  window.addEventListener('storage', storage);
  window.addEventListener('pagehide', invalidate);

  const show = (request: Request, started: number) => {
    if (disposed || reloading || started !== epoch || request.signal.aborted || notice || document.getElementById(noticeId)) return;
    const english = location.pathname === '/en' || location.pathname.startsWith('/en/');
    notice = document.createElement('aside');
    notice.id = noticeId;
    notice.setAttribute('role', 'alert');
    notice.className = 'fixed inset-x-4 bottom-4 z-50 rounded border bg-white p-4 text-black shadow-lg';
    const message = document.createElement('p');
    message.textContent = english
      ? 'The page could not be updated. Reload the current page to continue. Unsent input may be lost.'
      : '画面を更新できませんでした。現在のページを再読み込みしてください。未送信の入力は失われる場合があります。';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = english ? 'Reload page' : '再読み込み';
    button.addEventListener('click', () => {
      if (reloading || disposed || started !== epoch || request.signal.aborted) return;
      reloading = true;
      button.disabled = true;
      reload();
    });
    notice.append(message, button);
    (document.body ?? document.documentElement).append(notice);
    request.signal.addEventListener('abort', clear, { once: true });
    removeAbortListener = () => request.signal.removeEventListener('abort', clear);
  };

  return {
    async fetch(request: Request): Promise<Response> {
      const url = new URL(request.url);
      if (request.method !== 'GET' || url.origin !== origin || !url.pathname.endsWith('.rsc')) return send(request);
      if (request.signal.aborted) throw new DOMException('Request aborted', 'AbortError');
      const started = epoch;
      const response = await send(request);
      // Authentication errors and semantic Flight errors belong to the Router.
      // Its own clientVersion mismatch handling must also remain authoritative.
      const flight = /^text\/x-component(?:;|$)/i.test(response.headers.get('Content-Type') ?? '');
      if (flight || response.status === 401 || response.status === 403 || response.headers.has('X-Remix-Reload-Document')) return response;
      await response.body?.cancel().catch(() => undefined);
      show(request, started);
      throw new Error('The page could not be updated.');
    },
    dispose() {
      disposed = true;
      invalidate();
      window.removeEventListener(SESSION_CHANGING_EVENT, invalidate);
      window.removeEventListener(SESSION_CHECK_EVENT, invalidate);
      window.removeEventListener('storage', storage);
      window.removeEventListener('pagehide', invalidate);
    },
  };
}
