import { createAuthClient } from 'better-auth/react';
import { magicLinkClient, usernameClient } from 'better-auth/client/plugins';
import { apiKeyClient } from '@better-auth/api-key/client';
import { oauthProviderClient } from '@better-auth/oauth-provider/client';
import { fetchJsonResponse } from './jsonFetch';
import { API_URL } from './apiConfig';

/** Origin hosting Better Auth (`/api/auth`). */
const AUTH_BASE_URL = (API_URL.replace(/\/api\/?$/, '') || (globalThis.location?.origin ?? 'http://localhost')).replace(
  /\/+$/,
  '',
);

export const authClient = createAuthClient({
  baseURL: AUTH_BASE_URL,
  basePath: '/api/auth',
  fetchOptions: {
    credentials: 'include',
    customFetchImpl: fetchJsonResponse,
  },
  plugins: [magicLinkClient(), usernameClient(), apiKeyClient(), oauthProviderClient()],
});
