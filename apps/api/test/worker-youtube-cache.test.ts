import { Hono } from 'hono';
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { workerInternalRoutes } from '../src/features/worker-internal/routes';
import type { AppEnv, Bindings } from '../src/types/bindings';
import { createD1Fixture } from './persistence/d1-fixture';

const app = new Hono<AppEnv>().route('/internal/worker', workerInternalRoutes);
const secret = 'worker-test-key-0123456789-abcdefghijklmnop';
const origin = 'https://api.example.test';

function request(action: string, payload: unknown) {
  const path = `/internal/worker/transcription/${action}`;
  const body = JSON.stringify(payload), timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', secret).update(`videoq-worker-v1\n${timestamp}\nPOST\n${origin}\n${path}\n${body}`).digest('hex');
  return new Request(origin + path, { method: 'POST', body, headers: {
    'x-videoq-worker-timestamp': timestamp, 'x-videoq-worker-signature': signature,
  } });
}

describe('worker YouTube caption cache (#2174)', () => {
  it('is inert under user funding', async () => {
    const env = { WORKER_INTERNAL_API_SECRET: secret, PERSISTENCE_BACKEND: 'd1' } as unknown as Bindings;
    const get = await app.fetch(request('youtube-cache-get', { youtubeVideoId: 'abcdefghijk' }), env);
    expect(await get.json()).toEqual({ cached: null, stored: false });
  });

  it('stores and returns captions under operator funding', async () => {
    const fixture = await createD1Fixture();
    try {
      const env = { WORKER_INTERNAL_API_SECRET: secret, PERSISTENCE_BACKEND: 'd1', DB: fixture.database, YOUTUBE_IMPORT_FUNDING: 'operator' } as unknown as Bindings;
      expect(await (await app.fetch(request('youtube-cache-get', { youtubeVideoId: 'abcdefghijk' }), env)).json()).toEqual({ cached: null });
      const put = await app.fetch(request('youtube-cache-put', { youtubeVideoId: 'abcdefghijk', transcript: 'srt', durationSeconds: 61 }), env);
      expect(await put.json()).toEqual({ stored: true });
      expect(await (await app.fetch(request('youtube-cache-get', { youtubeVideoId: 'abcdefghijk' }), env)).json())
        .toEqual({ cached: { transcript: 'srt', durationSeconds: 61 } });
    } finally { await fixture.dispose(); }
  }, 30_000);

  it('rejects malformed video IDs and extra fields', async () => {
    const env = { WORKER_INTERNAL_API_SECRET: secret, PERSISTENCE_BACKEND: 'd1', YOUTUBE_IMPORT_FUNDING: 'operator', DB: {} } as unknown as Bindings;
    expect((await app.fetch(request('youtube-cache-get', { youtubeVideoId: '../etc' }), env)).status).toBe(400);
    expect((await app.fetch(request('youtube-cache-get', { youtubeVideoId: 'abcdefghijk', userId: 'owner' }), env)).status).toBe(400);
  });
});
