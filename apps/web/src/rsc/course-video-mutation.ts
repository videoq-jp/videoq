import { createTRPCClient, httpBatchLink, TRPCClientError } from '@trpc/client';
import type { AppRouter } from '@videoq/trpc';
import { API_URL } from '../lib/apiConfig';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';

export type CourseVideoMutation = { kind: 'remove'; videoId: number } | { kind: 'reorder'; videoIds: number[] };

/** Interaction-only transport. Authorization remains in the existing API. Writes are never retried. */
export async function saveCourseVideos(courseId: number, operation: CourseVideoMutation, locale: 'ja' | 'en', signal: AbortSignal) {
  let notified = false;
  const rejected = () => { if (!notified) { notified = true; notifySession(SESSION_CHECK_EVENT); } };
  const client = createTRPCClient<AppRouter>({ links: [httpBatchLink({
    url: `${API_URL.replace(/\/+$/, '')}/trpc`, headers: { 'Accept-Language': locale },
    fetch: async (input, init) => {
      const response = await fetch(input, { ...init, credentials: 'include', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) });
      if (response.status === 401 || response.status === 403) rejected();
      const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      if (contentType !== 'application/json' && !contentType?.endsWith('+json')) {
        await response.body?.cancel(); throw new Error('Course video update unavailable');
      }
      return response;
    },
  })] });
  try {
    if (operation.kind === 'remove') await client.memberships.removeVideo.mutate({ courseId, videoId: operation.videoId });
    else await client.memberships.reorderVideos.mutate({ courseId, videoIds: operation.videoIds });
  } catch (error) {
    const details: unknown = error instanceof TRPCClientError ? error.data : undefined;
    if (details && typeof details === 'object' && 'httpStatus' in details && (details.httpStatus === 401 || details.httpStatus === 403)) rejected();
    throw error;
  }
}
