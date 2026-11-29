import { createTRPCClient, httpBatchLink, TRPCClientError } from '@trpc/client';
import type { AppRouter } from '@videoq/trpc';
import { API_URL } from '../lib/apiConfig';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';

/** Interaction-only transport: no Query client or translation dictionaries. Never retries a write. */
export async function reorderCourseIds(courseIds: number[], locale: 'ja' | 'en', signal: AbortSignal) {
  let notified = false;
  const rejectedSession = () => { if (!notified) { notified = true; notifySession(SESSION_CHECK_EVENT); } };
  const client = createTRPCClient<AppRouter>({ links: [httpBatchLink({
    url: `${API_URL.replace(/\/+$/, '')}/trpc`,
    headers: { 'Accept-Language': locale },
    fetch: async (input, init) => {
      const response = await fetch(input, { ...init, credentials: 'include', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) });
      if (response.status === 401 || response.status === 403) rejectedSession();
      const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      if (contentType !== 'application/json' && !contentType?.endsWith('+json')) {
        await response.body?.cancel();
        throw new Error('Course ordering unavailable');
      }
      return response;
    },
  })] });
  try { await client.courses.reorder.mutate({ courseIds }); }
  catch (error) {
    const details: unknown = error instanceof TRPCClientError ? error.data : undefined;
    if (details && typeof details === 'object' && 'httpStatus' in details && (details.httpStatus === 401 || details.httpStatus === 403)) rejectedSession();
    throw error;
  }
}
