import { afterEach, describe, expect, it, vi } from 'vitest';
import { classroomOAuthTransport } from '../src/features/classroom/oauth-transport';
import { verifiedChannelIds, youtubeAuthorizationURL, youtubeOAuthConfigured, YOUTUBE_READONLY_SCOPE } from '../src/features/youtube-channels/oauth';
import type { Bindings } from '../src/types/bindings';

const env = { YOUTUBE_OAUTH_CLIENT_ID: 'client', YOUTUBE_OAUTH_CLIENT_SECRET: 'secret' } as Bindings;
const CHANNEL = 'UC' + 'a'.repeat(22);

afterEach(() => vi.restoreAllMocks());

describe('YouTube channel verification (#2176)', () => {
  it('is available only with OAuth credentials', async () => {
    expect(await youtubeOAuthConfigured({})).toBe(false);
    expect(await youtubeOAuthConfigured(env)).toBe(true);
  });

  it('reads the credentials from Secrets Store bindings', async () => {
    const stored = { YOUTUBE_OAUTH_CLIENT_ID: { get: async () => 'client' }, YOUTUBE_OAUTH_CLIENT_SECRET: { get: async () => 'secret' } } as Bindings;
    expect(await youtubeOAuthConfigured(stored)).toBe(true);
    const url = new URL(String(await youtubeAuthorizationURL(stored, 'https://videoq.jp', 'state-1', 'verifier-1')));
    expect(url.searchParams.get('client_id')).toBe('client');
    const missing = { ...stored, YOUTUBE_OAUTH_CLIENT_SECRET: { get: async () => { throw new Error('not found'); } } } as Bindings;
    expect(await youtubeOAuthConfigured(missing)).toBe(false);
  });

  it('asks only for read-only YouTube access with PKCE and no offline access', async () => {
    const url = new URL(String(await youtubeAuthorizationURL(env, 'https://videoq.jp', 'state-1', 'verifier-1')));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('scope')).toBe(YOUTUBE_READONLY_SCOPE);
    expect(url.searchParams.get('redirect_uri')).toBe('https://videoq.jp/api/youtube-channels/callback');
    expect(url.searchParams.get('state')).toBe('state-1');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('access_type')).not.toBe('offline');
  });

  it('lists the account\'s own channels with the one-time token', async () => {
    vi.spyOn(classroomOAuthTransport, 'exchange').mockResolvedValue({ accessToken: 'token', scopes: [YOUTUBE_READONLY_SCOPE] });
    const fetcher = vi.fn(async (url: URL, init?: RequestInit) => {
      expect(url.searchParams.get('mine')).toBe('true');
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token');
      return new Response(JSON.stringify({ items: [{ id: CHANNEL }] }), { status: 200 });
    });
    expect(await verifiedChannelIds(env, 'https://videoq.jp', 'code', 'verifier', fetcher as unknown as typeof fetch)).toEqual([CHANNEL]);
  });

  it('rejects malformed channel lists and failed lookups', async () => {
    vi.spyOn(classroomOAuthTransport, 'exchange').mockResolvedValue({ accessToken: 'token' });
    const malformed = vi.fn(async () => new Response(JSON.stringify({ items: [{ id: 'not-a-channel' }] }), { status: 200 }));
    await expect(verifiedChannelIds(env, 'https://videoq.jp', 'code', 'verifier', malformed as unknown as typeof fetch)).rejects.toThrow();
    const failed = vi.fn(async () => new Response('', { status: 403 }));
    await expect(verifiedChannelIds(env, 'https://videoq.jp', 'code', 'verifier', failed as unknown as typeof fetch)).rejects.toThrow('YouTube channel lookup failed');
  });
});
