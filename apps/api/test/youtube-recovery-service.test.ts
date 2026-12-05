import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ detail: vi.fn(), recovery: vi.fn(), retry: vi.fn(), dispatch: vi.fn() }));
vi.mock('../src/repositories/video-repository', () => ({ getVideoDetail: mocks.detail }));
vi.mock('../src/persistence/factory', () => ({ createVideoMutationRepository: async () => ({ youtubeRecovery: mocks.recovery, retryYoutube: mocks.retry }) }));
vi.mock('../src/lib/external-tasks', () => ({ processExternalTaskById: mocks.dispatch }));
import { getUserVideo, retryUserYoutubeVideo } from '../src/features/videos/service';
import type { Bindings } from '../src/types/bindings';
const env = {} as Bindings;
const now = Date.parse('2026-12-05T00:00:00Z');
beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(now);
  mocks.detail.mockResolvedValue({ id: 1, source_type: 'youtube', status: 'error' });
  mocks.recovery.mockResolvedValue(null);
});
afterEach(() => vi.useRealTimers());
it('does not read recovery state for a foreign or missing video', async () => {
  mocks.detail.mockResolvedValue(null);
  expect(await getUserVideo(env, 1, 'foreign')).toBeNull();
  expect(mocks.recovery).not.toHaveBeenCalled();
  expect(await retryUserYoutubeVideo(env, 1, 'foreign')).toEqual({ notFound: true });
  expect(mocks.retry).not.toHaveBeenCalled();
});
it('reports unknown automatic scheduling for legacy videos instead of inventing a retry', async () => {
  expect(await getUserVideo(env, 1, 'owner')).toMatchObject({ youtube_recovery: { automatic_retry_pending: null, manual_attempts_remaining: 5, manual_retry_available_at: null } });
});
it('returns the current pending state, remaining rolling budget and exact cooldown', async () => {
  mocks.recovery.mockResolvedValue({ automaticRetryPending: true, automaticAttempts: 2, manualAttempts: 2,
    manualWindowStartedAt: now - 86_400_000, lastManualAttemptAt: now - 10_000, manualAttemptTimes: [now - 86_400_000, now - 10_000] });
  expect(await getUserVideo(env, 1, 'owner')).toMatchObject({ youtube_recovery: { automatic_retry_pending: true, automatic_attempts: 2, manual_attempts_remaining: 4, manual_retry_available_at: now + 50_000 } });
});
it('does not dispatch another job when durable admission rejects the rate limit', async () => {
  mocks.retry.mockResolvedValue({ accepted: false, taskId: null, retryAfterSeconds: 50 });
  expect(await retryUserYoutubeVideo(env, 1, 'owner')).toEqual({ rateLimited: 50 });
  expect(mocks.dispatch).not.toHaveBeenCalled();
});
