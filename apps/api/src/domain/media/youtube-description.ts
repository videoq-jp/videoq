/** Maximum stored Description size in Unicode code points; never truncate source text. */
export const MAX_DESCRIPTION_CHARACTERS = 100_000;
const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;
export function validateYoutubeDescription(value: unknown): string {
  if (typeof value !== 'string' || value.includes('\u0000') || /[\uD800-\uDFFF]/u.test(value) || Array.from(value).length > MAX_DESCRIPTION_CHARACTERS) {
    throw new Error('Invalid YouTube description');
  }
  return value;
}
export function validDescriptionVideoId(value: string): boolean { return videoIdPattern.test(value); }

export const YOUTUBE_DESCRIPTION_READ_ONLY_MESSAGE = 'YouTube descriptions come from YouTube and cannot be edited.';
/**
 * A YouTube video's Description is never client-writable (#1961). An empty or
 * unchanged value is accepted for existing clients, and is never written.
 */
export function rejectsYoutubeDescriptionInput(supplied: string, stored: string): boolean {
  return supplied.trim() !== '' && supplied !== stored;
}

export type YoutubeDescriptionImportStatus = 'imported' | 'empty' | 'unavailable' | 'too_large';

/**
 * Retention of Data API sourced descriptions (YouTube API Services Developer
 * Policies III.E.4: refresh or delete within 30 calendar days). Maintenance runs
 * once a day at a slightly varying time, so the run that is nominally 28 days after a
 * fetch may not clear the text yet. The next one does, and one more missed run still
 * stays within 30 days.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
export const DESCRIPTION_REFRESH_AFTER_MS = 24 * DAY_MS;
export const DESCRIPTION_EXPIRE_AFTER_MS = 28 * DAY_MS;
/** A video must be absent from two separate runs before its text is removed. */
export const DESCRIPTION_MISSING_CONFIRMATION_MS = DAY_MS / 2;
/** videos.list accepts at most 50 comma-separated IDs per request. */
export const DESCRIPTION_REFRESH_BATCH_SIZE = 50;
export const DESCRIPTION_REFRESH_BATCHES_PER_RUN = 20;
