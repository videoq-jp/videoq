import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppEnv, Bindings } from '../src/types/bindings';

const CHANNEL = 'UC' + 'a'.repeat(22);
const state = vi.hoisted(() => ({ userId: 'user-1', records: new Map<string, { kind: string; payload: Record<string, unknown> }>() }));
const mocks = vi.hoisted(() => ({ verifiedChannelIds: vi.fn(), addVerifiedChannels: vi.fn(), refreshOwnerCourses: vi.fn() }));

vi.mock('../src/middleware/auth', () => ({
  sessionMethod: vi.fn(),
  requireAuth: () => async (c: { set: (key: string, value: unknown) => void }, next: () => Promise<void>) => { c.set('userId', state.userId); await next(); },
}));
// Same contract as the real store: read returns the payload, consume only reports the deletion.
vi.mock('../src/features/lti/store', () => ({
  putCredential: vi.fn(async (_env, id: string, kind: string, payload: Record<string, unknown>) => { state.records.set(id, { kind, payload }); }),
  readCredential: vi.fn(async (_env, id: string, kind: string) => state.records.get(id)?.kind === kind ? state.records.get(id)!.payload : null),
  consumeCredential: vi.fn(async (_env, id: string, kind: string) => state.records.get(id)?.kind === kind && state.records.delete(id)),
}));
vi.mock('../src/features/youtube-channels/oauth', async original => ({
  ...await original<typeof import('../src/features/youtube-channels/oauth')>(), verifiedChannelIds: mocks.verifiedChannelIds,
}));
vi.mock('../src/persistence/factory', () => ({ createPublicCourseRepository: async () => ({ addVerifiedChannels: mocks.addVerifiedChannels }) }));
vi.mock('../src/integrations/public-courses', () => ({ publicCourseService: async () => ({ refreshOwnerCourses: mocks.refreshOwnerCourses }) }));

const { youtubeChannelRoutes } = await import('../src/features/youtube-channels/routes');
const env = { YOUTUBE_OAUTH_CLIENT_ID: 'client', YOUTUBE_OAUTH_CLIENT_SECRET: 'secret', FRONTEND_URL: 'https://videoq.jp' } as Bindings;
const app = new Hono<AppEnv>();
app.route('/api/youtube-channels', youtubeChannelRoutes);
const get = (path: string) => app.request('https://videoq.jp/api/youtube-channels' + path, {}, env);

async function connect() {
  const res = await get('/connect');
  expect(res.status).toBe(302);
  return new URL(res.headers.get('Location')!).searchParams.get('state')!;
}

beforeEach(() => {
  state.userId = 'user-1';
  state.records.clear();
  vi.clearAllMocks();
  mocks.verifiedChannelIds.mockResolvedValue([CHANNEL]);
});

describe('YouTube channel verification callback (#2176)', () => {
  it('verifies the channel with the stored PKCE verifier, once', async () => {
    const issued = await connect();
    const res = await get(`/callback?state=${issued}&code=code-1`);
    expect(res.headers.get('Location')).toBe('https://videoq.jp/settings?youtube_channels=connected#youtube-channels');
    expect(mocks.verifiedChannelIds).toHaveBeenCalledWith(env, 'https://videoq.jp', 'code-1', expect.any(String));
    expect(mocks.addVerifiedChannels).toHaveBeenCalledWith('user-1', [CHANNEL]);
    expect(mocks.refreshOwnerCourses).toHaveBeenCalledWith('user-1');

    const replay = await get(`/callback?state=${issued}&code=code-1`);
    expect(replay.headers.get('Location')).toContain('youtube_channels=failed');
    expect(mocks.verifiedChannelIds).toHaveBeenCalledTimes(1);
  });

  it('rejects a state started by another account and keeps it unused', async () => {
    const issued = await connect();
    state.userId = 'user-2';
    const res = await get(`/callback?state=${issued}&code=code-1`);
    expect(res.headers.get('Location')).toContain('youtube_channels=failed');
    expect(mocks.verifiedChannelIds).not.toHaveBeenCalled();
    expect(state.records.size).toBe(1);
  });

  it('reports an account without channels', async () => {
    mocks.verifiedChannelIds.mockResolvedValue([]);
    const res = await get(`/callback?state=${await connect()}&code=code-1`);
    expect(res.headers.get('Location')).toContain('youtube_channels=none');
    expect(mocks.addVerifiedChannels).not.toHaveBeenCalled();
  });
});
