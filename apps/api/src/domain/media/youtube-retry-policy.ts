/** User-triggered attempts are distinct from the queue's bounded automatic deliveries. */
export const YOUTUBE_MANUAL_RETRY_COOLDOWN_MS = 60_000;
export const YOUTUBE_MANUAL_RETRY_WINDOW_MS = 24 * 60 * 60_000;
export const YOUTUBE_MANUAL_RETRY_LIMIT = 5;
export const YOUTUBE_AUTOMATIC_ATTEMPT_LIMIT = 5;

export type YoutubeRetryBudget = {
  manualAttempts: number;
  manualAttemptTimes?: number[];
  manualWindowStartedAt: number;
  lastManualAttemptAt: number | null;
};
export type YoutubeManualRetryDecision =
  | { allowed: true; budget: YoutubeRetryBudget }
  | { allowed: false; reason: 'cooldown' | 'daily_limit'; retryAfterSeconds: number };

export function youtubeRecentManualAttempts(budget: YoutubeRetryBudget | null, now: number): number[] {
  const times = budget?.manualAttemptTimes ?? Array.from({ length: budget?.manualAttempts ?? 0 }, () => budget!.manualWindowStartedAt);
  return times.filter(time => time > now - YOUTUBE_MANUAL_RETRY_WINDOW_MS).sort((a, b) => a - b);
}

export function youtubeManualRetry(budget: YoutubeRetryBudget | null, now: number): YoutubeManualRetryDecision {
  const cooldown = budget?.lastManualAttemptAt === null || budget?.lastManualAttemptAt === undefined
    ? 0 : budget.lastManualAttemptAt + YOUTUBE_MANUAL_RETRY_COOLDOWN_MS - now;
  const recent = youtubeRecentManualAttempts(budget, now);
  const dailyWait = recent.length >= YOUTUBE_MANUAL_RETRY_LIMIT
    ? recent[0] + YOUTUBE_MANUAL_RETRY_WINDOW_MS - now : 0;
  if (dailyWait > 0 || cooldown > 0) return {
    allowed: false, reason: dailyWait >= cooldown ? 'daily_limit' : 'cooldown',
    retryAfterSeconds: Math.ceil(Math.max(dailyWait, cooldown) / 1000),
  };
  return { allowed: true, budget: {
    manualAttemptTimes: [...recent, now],
    manualAttempts: recent.length + 1,
    manualWindowStartedAt: recent[0] ?? now,
    lastManualAttemptAt: now,
  } };
}

export function youtubeAutomaticRetry(errorCode: string | null, attempts: number): boolean {
  return attempts < YOUTUBE_AUTOMATIC_ATTEMPT_LIMIT &&
    (errorCode === 'YOUTUBE_PROVIDER_UNAVAILABLE' || errorCode === 'TRANSCRIPTION_FAILED');
}

const retryJobPrefix = 'yt-retry:';
/** Existing job identity carries recovery ownership without changing the wire payload/hash. */
export function youtubeRecoveryJobId(generation: string, identity: string): string {
  return `${retryJobPrefix}${generation}:${identity}`;
}
export function youtubeRecoveryGeneration(jobId: string): string | null {
  return /^yt-retry:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):[0-9a-f-]{1,64}$/.exec(jobId)?.[1] ?? null;
}
