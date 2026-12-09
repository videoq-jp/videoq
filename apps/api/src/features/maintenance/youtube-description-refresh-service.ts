import {
  DESCRIPTION_EXPIRE_AFTER_MS,
  DESCRIPTION_MISSING_CONFIRMATION_MS,
  DESCRIPTION_REFRESH_AFTER_MS,
  DESCRIPTION_REFRESH_BATCH_SIZE,
  DESCRIPTION_REFRESH_BATCHES_PER_RUN,
  validDescriptionVideoId,
} from '../../domain/media/youtube-description';
import type { DueYoutubeDescription, YoutubeDescriptionChange, YoutubeDescriptionRepository } from '../../persistence/contracts/youtube-description-repository';

export type YoutubeDescriptionLookup =
  /** `null` marks unusable text; an ID absent from the map is unavailable. */
  | { videos: ReadonlyMap<string, string | null> }
  /** `stop`: the provider is failing, so further requests this run would only spend quota. */
  | { failure: string; stop: boolean };

export interface YoutubeDescriptionRefreshDependencies {
  repository: Pick<YoutubeDescriptionRepository, 'expire' | 'due' | 'pending' | 'unfetched' | 'apply'>;
  /** Absent when no API key is configured or the edition has no YouTube feature. */
  lookup?: (youtubeVideoIds: string[]) => Promise<YoutubeDescriptionLookup>;
  /**
   * Opt-in (#1963): also replace rows never fetched through the Data API, which can
   * discard user-typed text. It only uses requests that due and pending rows leave unused.
   */
  backfill?: boolean;
}

export type YoutubeDescriptionRefreshResult = {
  expired: number; due: number; refreshed: number; markedMissing: number; clearedMissing: number;
  invalid: number; failedBatches: number; pending: number; backfill: number; failure?: string; skipped?: 'NOT_CONFIGURED';
};

/** Rows that the requests needed for `count` IDs could have carried. */
const wholeRequests = (count: number) => Math.ceil(count / DESCRIPTION_REFRESH_BATCH_SIZE) * DESCRIPTION_REFRESH_BATCH_SIZE;
const before = (now: Date, ageMs: number) => new Date(now.getTime() - ageMs).toISOString();

export async function refreshYoutubeDescriptions(deps: YoutubeDescriptionRefreshDependencies, now: Date): Promise<YoutubeDescriptionRefreshResult> {
  // Expiry runs first so that retention holds whatever happens to the provider.
  const expired = await deps.repository.expire(before(now, DESCRIPTION_EXPIRE_AFTER_MS));
  const result: YoutubeDescriptionRefreshResult = { expired, due: 0, refreshed: 0, markedMissing: 0, clearedMissing: 0, invalid: 0, failedBatches: 0, pending: 0, backfill: 0 };
  if (!deps.lookup) return { ...result, skipped: 'NOT_CONFIGURED' };
  const lookup = deps.lookup;
  const dueBefore = before(now, DESCRIPTION_REFRESH_AFTER_MS);
  const confirmedBefore = now.getTime() - DESCRIPTION_MISSING_CONFIRMATION_MS;

  /** Returns false once the provider is failing and the run should end. */
  async function reconcile(rows: DueYoutubeDescription[], fetchedBefore: string | null, firstFetch = false): Promise<boolean> {
    const times = { now: now.toISOString(), fetchedBefore };
    for (let start = 0; start < rows.length; start += DESCRIPTION_REFRESH_BATCH_SIZE) {
      const batch = rows.slice(start, start + DESCRIPTION_REFRESH_BATCH_SIZE);
      const response = await lookup([...new Set(batch.map(row => row.youtubeVideoId))]);
      if ('failure' in response) {
        result.failedBatches++;
        result.failure = response.failure;
        if (response.stop) return false;
        if (firstFetch) await deps.repository.apply(batch.map(({ videoId, youtubeVideoId }) => ({ kind: 'defer', videoId, youtubeVideoId })), times);
        continue;
      }
      const changes: YoutubeDescriptionChange[] = [];
      for (const { videoId, youtubeVideoId, missingSince } of batch) {
        const description = response.videos.get(youtubeVideoId);
        if (description === null) result.invalid++;
        if (typeof description === 'string') {
          changes.push({ kind: 'refresh', videoId, youtubeVideoId, description });
          result.refreshed++;
        } else if (firstFetch) {
          // Nothing to keep or remove yet; try again after the rows that have waited longer.
          changes.push({ kind: 'defer', videoId, youtubeVideoId });
        } else if (description === null) {
          continue;
        } else if (!missingSince) {
          changes.push({ kind: 'mark_missing', videoId, youtubeVideoId });
          result.markedMissing++;
        } else if (Date.parse(missingSince) <= confirmedBefore) {
          changes.push({ kind: 'clear_missing', videoId, youtubeVideoId });
          result.clearedMissing++;
        }
      }
      await deps.repository.apply(changes, times);
    }
    return true;
  }

  const limit = DESCRIPTION_REFRESH_BATCH_SIZE * DESCRIPTION_REFRESH_BATCHES_PER_RUN;
  const due = await deps.repository.due(dueBefore, limit);
  result.due = due.length;
  if (!await reconcile(due, dueBefore)) return result;
  // Retention comes first; first fetches, then the backfill, share the requests left over.
  let unused = limit - wholeRequests(due.length);
  if (unused <= 0) return result;
  // A malformed stored ID would fail its whole request, so it is never sent.
  const sendable = (rows: DueYoutubeDescription[]) => rows.filter(row => validDescriptionVideoId(row.youtubeVideoId));
  const pending = sendable(await deps.repository.pending(unused));
  result.pending = pending.length;
  if (!await reconcile(pending, null, true) || !deps.backfill) return result;
  unused -= wholeRequests(pending.length);
  if (unused <= 0) return result;
  const backfill = sendable(await deps.repository.unfetched(unused));
  result.backfill = backfill.length;
  await reconcile(backfill, null);
  return result;
}
