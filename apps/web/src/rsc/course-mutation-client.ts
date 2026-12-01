import { createTRPCClient, httpBatchLink, TRPCClientError } from '@trpc/client';
import type { AppRouter } from '@videoq/trpc';
import { API_URL } from '../lib/apiConfig';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';

/** Shared interaction-only client; no automatic mutation retry. */
export async function withCourseMutation<T>(locale: 'ja' | 'en', signal: AbortSignal, unavailable: string,
  operation: (client: ReturnType<typeof createTRPCClient<AppRouter>>) => Promise<T>): Promise<T> {
  let notified = false;
  const rejected = () => { if (!notified) { notified = true; notifySession(SESSION_CHECK_EVENT); } };
  const client = createTRPCClient<AppRouter>({ links: [httpBatchLink({
    url: `${API_URL.replace(/\/+$/, '')}/trpc`, headers: { 'Accept-Language': locale },
    fetch: async (input, init) => {
      const response = await fetch(input, { ...init, credentials: 'include', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) });
      if (response.status === 401 || response.status === 403) rejected();
      const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      if (contentType !== 'application/json' && !contentType?.endsWith('+json')) {
        await response.body?.cancel(); throw new Error(unavailable);
      }
      return response;
    },
  })] });
  try { return await operation(client);
  } catch (error) {
    const details: unknown = error instanceof TRPCClientError ? error.data : undefined;
    if (details && typeof details === 'object' && 'httpStatus' in details && (details.httpStatus === 401 || details.httpStatus === 403)) rejected();
    throw error;
  }
}
