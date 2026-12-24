import { google } from 'better-auth/social-providers';
import { createAuthorizationURL } from 'better-auth/oauth2';
import { z } from 'zod';
import { classroomOAuthTransport } from '../classroom/oauth-transport';
import { readOptionalSecret } from '../../lib/secret-binding';
import type { Bindings } from '../../types/bindings';

/**
 * Prove ownership of YouTube channels with Google OAuth (#2176). Only the read-only YouTube
 * scope is requested, the access token is used once to list the account's channels and is
 * never stored, and no refresh token is requested.
 */
export const YOUTUBE_READONLY_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

type OAuthEnv = Pick<Bindings, 'YOUTUBE_OAUTH_CLIENT_ID' | 'YOUTUBE_OAUTH_CLIENT_SECRET'>;

async function credentials(env: OAuthEnv) {
  const [clientId, clientSecret] = await Promise.all([readOptionalSecret(env.YOUTUBE_OAUTH_CLIENT_ID), readOptionalSecret(env.YOUTUBE_OAUTH_CLIENT_SECRET)]);
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

export async function youtubeOAuthConfigured(env: OAuthEnv): Promise<boolean> {
  return Boolean(await credentials(env));
}

async function provider(env: OAuthEnv) {
  const configured = await credentials(env);
  if (!configured) throw new Error('YouTube OAuth credentials are required');
  return google(configured);
}

export function youtubeCallbackUri(origin: string) {
  return `${origin.replace(/\/+$/, '')}/api/youtube-channels/callback`;
}

export async function youtubeAuthorizationURL(env: Bindings, origin: string, state: string, verifier: string) {
  return createAuthorizationURL({
    id: 'google', options: (await provider(env)).options,
    authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    redirectURI: youtubeCallbackUri(origin), state, codeVerifier: verifier,
    scopes: [YOUTUBE_READONLY_SCOPE], prompt: 'select_account consent',
  });
}

const channelList = z.object({ items: z.array(z.object({ id: z.string().regex(/^UC[A-Za-z0-9_-]{22}$/) })).max(100).optional() });

/** Exchange the code, list the channels the account owns, and discard the token. */
export async function verifiedChannelIds(env: Bindings, origin: string, code: string, verifier: string, fetcher: typeof fetch = fetch): Promise<string[]> {
  const tokens = await classroomOAuthTransport.exchange((await provider(env)).options, code, verifier, youtubeCallbackUri(origin));
  if (!tokens.accessToken || !(tokens.scopes ?? [YOUTUBE_READONLY_SCOPE]).some(scope => scope.includes('youtube'))) throw new Error('YouTube authorization failed');
  const url = new URL('https://www.googleapis.com/youtube/v3/channels');
  url.searchParams.set('part', 'id');
  url.searchParams.set('mine', 'true');
  url.searchParams.set('maxResults', '50');
  const response = await fetcher(url, { headers: { Authorization: `Bearer ${tokens.accessToken}`, Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('YouTube channel lookup failed');
  }
  return (channelList.parse(await response.json()).items ?? []).map(item => item.id);
}
