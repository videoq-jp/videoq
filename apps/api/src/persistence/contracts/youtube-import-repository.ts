import type { YoutubeImportAllowance, YoutubeImportGlobalCaps } from '@videoq/domain/youtube-import';

export type YoutubeImportReservationInput = {
  userId: string;
  youtubeVideoId: string;
  allowance: YoutubeImportAllowance;
  /** Allowance for this user and `allowance` in the current period; null for no personal limit. */
  limit: number | null;
  /** ISO timestamps: start of the current UTC month and day. */
  periodStart: string;
  dayStart: string;
  caps: YoutubeImportGlobalCaps;
};

export type YoutubeImportReservationResult =
  | { id: number }
  | { refused: 'user_limit' | 'global_daily' | 'global_monthly' };

/** Monthly YouTube import allowance under operator funding (#2174). */
export interface YoutubeImportRepository {
  /** The subscription that decides the user's monthly limit; null when the user is missing. */
  plan(userId: string): Promise<{ planCode: string; subscriptionStatus: string | null; role: string; quotaSource: string } | null>;
  /** Admit and record one import in a single statement, so concurrent requests cannot exceed a limit together. */
  reserve(input: YoutubeImportReservationInput): Promise<YoutubeImportReservationResult>;
  /** Return an admission whose video could not be created. */
  release(id: number): Promise<void>;
  /** Imports recorded for the user and allowance since `periodStart`. */
  used(userId: string, allowance: YoutubeImportAllowance, periodStart: string): Promise<number>;
}

export type CachedYoutubeTranscript = { transcript: string; durationSeconds: number };

/** Captions fetched with VideoQ's key, reused across users while fresh (#2174). */
export interface YoutubeTranscriptCacheRepository {
  get(youtubeVideoId: string, freshAfter: string): Promise<CachedYoutubeTranscript | null>;
  put(youtubeVideoId: string, value: CachedYoutubeTranscript): Promise<void>;
}
