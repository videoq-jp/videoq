import { describe, expect, it, vi } from 'vitest';
import { fetchJsonResponse } from '@/lib/jsonFetch';
import { SERVICE_PAUSE_EVENT } from '@/lib/servicePause';

// tRPC (upload procedures, chat.send) goes through this transport, so the
// kill switch 503 must reach the service-pause banner from here.
function listen() {
  const listener = vi.fn();
  window.addEventListener(SERVICE_PAUSE_EVENT, listener);
  return { listener, stop: () => window.removeEventListener(SERVICE_PAUSE_EVENT, listener) };
}

describe('JSON API transport service pause', () => {
  it.each(['upload', 'chat'] as const)('announces a %s kill switch 503 and keeps the body readable for the caller', async (feature) => {
    const { listener, stop } = listen();
    try {
      const body = { error: { code: 'FEATURE_PAUSED', details: { feature } } };
      const response = Response.json(body, { status: 503 });
      expect(await fetchJsonResponse('/api/trpc/example', { method: 'POST' }, vi.fn(async () => response))).toBe(response);
      expect(listener).toHaveBeenCalledTimes(1);
      expect((listener.mock.calls[0][0] as CustomEvent).detail).toEqual({ kind: 'feature', feature });
      expect(await response.json()).toEqual(body);
    } finally {
      stop();
    }
  });

  it('does not announce an ordinary 503 JSON error', async () => {
    const { listener, stop } = listen();
    try {
      await fetchJsonResponse('/api/example', { method: 'POST' }, async () => Response.json({ error: { code: 'UNAVAILABLE' } }, { status: 503 }));
      expect(listener).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });
});
