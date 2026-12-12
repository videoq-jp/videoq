import {
  lmsPairing,
  moodleManagementContext,
  teachingConnections,
  teachingReview,
} from '@videoq/trpc/moodle-management';
import { API_URL } from './apiConfig';
import { ApiError } from './api-error';
import { ApiResponseError, fetchJsonResponse } from './jsonFetch';
import { TRPC_UNAUTHORIZED_EVENT } from './trpc';

type Schema<T> = { safeParse(value: unknown): { success: true; data: T } | { success: false } };

/** A failed Teaching/LMS request. `status` is 0 when no HTTP response was received. */
export class LmsApiError extends ApiError {
  readonly status: number;

  constructor(status: number, code: string) {
    super(`LMS request failed (${code}, HTTP ${status})`, code);
    this.name = 'LmsApiError';
    this.status = status;
  }
}

function notifyUnauthorized(): void {
  // AuthProvider revalidates the session; a stale cookie then leads to the login page.
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(TRPC_UNAUTHORIZED_EVENT));
}

function errorCode(body: unknown): string | undefined {
  if (!body || typeof body !== 'object' || !('error' in body)) return undefined;
  const error = body.error;
  return error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
}

/** JSON request to the Teaching/LMS REST endpoints; every success body is schema-validated. */
async function requestJson<T>(path: string, schema: Schema<T>, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetchJsonResponse(API_URL.replace(/\/+$/, '') + path, {
      credentials: 'include',
      ...init,
      ...(init.body === undefined ? {} : { headers: { 'Content-Type': 'application/json' } }),
    });
  } catch (error) {
    if (error instanceof ApiResponseError) {
      if (error.status === 401) notifyUnauthorized();
      throw new LmsApiError(error.status, error.code);
    }
    throw error;
  }
  if (response.status === 401) notifyUnauthorized();
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) throw new LmsApiError(response.status, errorCode(body) ?? 'HTTP_ERROR');
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new LmsApiError(response.status, 'INVALID_API_RESPONSE');
  return parsed.data;
}

const post = (body: unknown, signal?: AbortSignal): RequestInit => ({
  method: 'POST', body: JSON.stringify(body), ...(signal ? { signal } : {}),
});

export type TeachingReview = ReturnType<typeof teachingReview.parse>;
export type TeachingConnection = ReturnType<typeof teachingConnections.parse>['connections'][number];

/** Commands whose success body the UI does not read; the status alone decides. */
const acknowledged: Schema<void> = { safeParse: () => ({ success: true, data: undefined }) };

export const teachingApi = {
  review: (ticket: string, signal?: AbortSignal) => requestJson('/teaching/review', teachingReview, post({ ticket }, signal)),
  connect: (ticket: string, courseId: number) => requestJson('/teaching/connect', acknowledged, post({ ticket, courseId })),
  connections: async (signal?: AbortSignal) =>
    (await requestJson('/teaching/connections', teachingConnections, signal ? { signal } : {})).connections,
  disconnect: (id: string) =>
    requestJson('/teaching/connections/' + encodeURIComponent(id) + '/disconnect', acknowledged, post({})),
};

export const lmsApi = {
  pair: (input: { moodleUrl: string; codeChallenge: string }) => requestJson('/lms/pairing', lmsPairing, post(input)),
  managementContext: (input: unknown, signal?: AbortSignal) =>
    requestJson('/lms/pairing/management', moodleManagementContext, post(input, signal)),
};
