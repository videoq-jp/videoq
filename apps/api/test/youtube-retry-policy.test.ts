import { describe, expect, it } from 'vitest';
import { youtubeManualRetry, youtubeAutomaticRetry, YOUTUBE_MANUAL_RETRY_WINDOW_MS } from '../src/domain/media/youtube-retry-policy';

const now = Date.parse('2026-12-05T00:00:00Z');
describe('bounded YouTube recovery policy', () => {
  it('starts a rolling window on the first manually requested retry', () => {
    expect(youtubeManualRetry(null, now)).toEqual({ allowed: true, budget: { manualAttemptTimes: [now], manualAttempts: 1, manualWindowStartedAt: now, lastManualAttemptAt: now } });
  });
  it('requires a full minute between manual attempts and reports the remaining wait', () => {
    const budget = { manualAttempts: 1, manualWindowStartedAt: now, lastManualAttemptAt: now };
    expect(youtubeManualRetry(budget, now + 59_001)).toEqual({ allowed: false, reason: 'cooldown', retryAfterSeconds: 1 });
    expect(youtubeManualRetry(budget, now + 60_000)).toMatchObject({ allowed: true, budget: { manualAttempts: 2, manualWindowStartedAt: now, lastManualAttemptAt: now + 60_000 } });
  });
  it('allows five manual attempts but refuses the sixth until the rolling day ends', () => {
    const budget = { manualAttempts: 4, manualWindowStartedAt: now, lastManualAttemptAt: now };
    const fifth = youtubeManualRetry(budget, now + 60_000);
    expect(fifth).toMatchObject({ allowed: true, budget: { manualAttempts: 5 } });
    if (!fifth.allowed) throw Error('Fifth attempt must be admitted');
    expect(youtubeManualRetry(fifth.budget, now + 120_000)).toEqual({ allowed: false, reason: 'daily_limit', retryAfterSeconds: 86_280 });
    expect(youtubeManualRetry(fifth.budget, now + YOUTUBE_MANUAL_RETRY_WINDOW_MS)).toMatchObject({ allowed: true, budget: { manualAttempts: 2, manualWindowStartedAt: now + 60_000 } });
  });
  it('keeps a recent cooldown even when the previous daily window has just expired', () => {
    expect(youtubeManualRetry({ manualAttempts: 5, manualWindowStartedAt: now - YOUTUBE_MANUAL_RETRY_WINDOW_MS, lastManualAttemptAt: now - 10_000 }, now)).toEqual({ allowed: false, reason: 'cooldown', retryAfterSeconds: 50 });
  });
  it('bounds transient automatic attempts and never automatically repeats permanent/quota failures', () => {
    expect(youtubeAutomaticRetry('YOUTUBE_PROVIDER_UNAVAILABLE', 4)).toBe(true);
    expect(youtubeAutomaticRetry('TRANSCRIPTION_FAILED', 4)).toBe(true);
    expect(youtubeAutomaticRetry('YOUTUBE_PROVIDER_UNAVAILABLE', 5)).toBe(false);
    for (const code of ['YOUTUBE_KEY_MISSING', 'YOUTUBE_AUTH_FAILED', 'YOUTUBE_PROVIDER_QUOTA', 'YOUTUBE_CAPTIONS_UNAVAILABLE', 'PROCESSING_QUOTA_EXCEEDED', null]) {
      expect(youtubeAutomaticRetry(code, 1)).toBe(false);
    }
  });
});

it('expires individual manual attempts instead of resetting the entire budget at the first boundary', () => {
  const budget = { manualAttempts: 5, manualWindowStartedAt: now, lastManualAttemptAt: now + 240_000, manualAttemptTimes: [now, now + 60_000, now + 120_000, now + 180_000, now + 240_000] };
  const replacement = youtubeManualRetry(budget, now + YOUTUBE_MANUAL_RETRY_WINDOW_MS);
  expect(replacement).toMatchObject({ allowed: true, budget: { manualAttempts: 5, manualWindowStartedAt: now + 60_000 } });
  if (!replacement.allowed) throw Error('The oldest attempt has expired');
  expect(youtubeManualRetry(replacement.budget, now + YOUTUBE_MANUAL_RETRY_WINDOW_MS + 30_000)).toEqual({ allowed: false, reason: 'daily_limit', retryAfterSeconds: 30 });
});

it('round-trips a generation through the existing identity without changing the job payload', async () => {
  const { youtubeRecoveryJobId, youtubeRecoveryGeneration } = await import('../src/domain/media/youtube-retry-policy');
  const generation = '12345678-1234-1234-1234-123456789abc';
  const id = youtubeRecoveryJobId(generation, 'a'.repeat(64));
  expect(id.length).toBeLessThanOrEqual(128);
  expect(youtubeRecoveryGeneration(id)).toBe(generation);
  expect(youtubeRecoveryGeneration('an-existing-job-id')).toBeNull();
  expect(youtubeRecoveryGeneration('yt-retry:invalid:123')).toBeNull();
});
