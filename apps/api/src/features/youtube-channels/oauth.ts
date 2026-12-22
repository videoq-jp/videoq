import { google } from 'better-auth/social-providers';
import { createAuthorizationURL } from 'better-auth/oauth2';
import { z } from 'zod';
import { classroomOAuthTransport } from '../classroom/oauth-transport';
import type { Bindings } from '../../types/bindings';

/**
 * Prove ownership of YouTube channels with Google OAuth (#2176). Only the read-only YouTube
 * scope is requested, the access token is used once to list the account's channels and is
 * never stored, and no refresh token is requested.
 */
export const YOUTUBE_READONLY_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

export function youtubeOAuthConfigured(env: Pick<Bindings, 'YOUTUBE_OAUTH_CLIENT_ID' | 'YOUTUBE_OAUTH_CLIENT_SECRET'>): boolean {
  return Boolean(env.YOUTUBE_OAUTH_CLIENT_ID && env.YOUTUBE_OAUTH_CLIENT_SECRET);
}

function provider(env: Bindings) {
  if (!env.YOUTUBE_OAUTH_CLIENT_ID || !env.YOUTUBE_OAUTH_CLIENT_SECRET) throw new Error('YouTube OAuth credentials are required');
  return google({ clientId: env.YOUTUBE_OAUTH_CLIENT_ID, clientSecret: env.YOUTUBE_OAUTH_CLIENT_SECRET });
}

export function youtubeCallbackUri(origin: string) {
  return `${origin.replace(/\/+$/, '')}/api/youtube-channels/callback`;
}

export function youtubeAuthorizationURL(env: Bindings, origin: string, state: string, verifier: string) {
  return createAuthorizationURL({
    id: 'google', options: provider(env).options,
    authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    redirectURI: youtubeCallbackUri(origin), state, codeVerifier: verifier,
    scopes: [YOUTUBE_READONLY_SCOPE], prompt: 'select_account consent',
  });
}

const channelList = z.object({ items: z.array(z.object({ id: z.string().regex(/^UC[A-Za-z0-9_-]{22}$/) })).max(100).optional() });

/** Exchange the code, list the channels the account owns, and discard the token. */
export async function verifiedChannelIds(env: Bindings, origin: string, code: string, verifier: string, fetcher: typeof fetch = fetch): Promise<string[]> {
  const tokens = await classroomOAuthTransport.exchange(provider(env).options, code, verifier, youtubeCallbackUri(origin));
  if (!tokens.accessToken || !(tokens.scopes ?? [YOUTUBE_READONLY_SCOPE]).some(scope => scope.includes('youtube'))) throw new Error('YouTube authorization failed');
  const url = new URL('https://www.googleapis.com/youtube/v3/channels');
  url.searchParams.set('part', 'id');
  url.searchParams.set('mine', 'true');
  url.searchParams.set('maxResults', '50');
  const response = await fetcher(url, { headers: { Authorization: `Bearer ${tokens.accessToken}`, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(10_000) });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('YouTube channel lookup failed');
  }
  return (channelList.parse(await response.json()).items ?? []).map(item => item.id);
}
