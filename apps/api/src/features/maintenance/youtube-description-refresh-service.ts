import {
  DESCRIPTION_EXPIRE_AFTER_MS,
  DESCRIPTION_MISSING_CONFIRMATION_MS,
  DESCRIPTION_REFRESH_AFTER_MS,
  DESCRIPTION_REFRESH_BATCH_SIZE,
  DESCRIPTION_REFRESH_BATCHES_PER_RUN,
} from '../../domain/media/youtube-description';
import type { YoutubeDescriptionChange, YoutubeDescriptionRepository } from '../../persistence/contracts/youtube-description-repository';

export type YoutubeDescriptionLookup =
  /** `null` marks unusable text; an ID absent from the map is unavailable. */
  | { videos: ReadonlyMap<string, string | null> }
  /** `stop`: the provider is failing, so further requests this run would only spend quota. */
  | { failure: string; stop: boolean };

export interface YoutubeDescriptionRefreshDependencies {
  repository: Pick<YoutubeDescriptionRepository, 'expire' | 'due' | 'apply'>;
  /** Absent when no API key is configured or the edition has no YouTube feature. */
  lookup?: (youtubeVideoIds: string[]) => Promise<YoutubeDescriptionLookup>;
}

export type YoutubeDescriptionRefreshResult = {
  expired: number; due: number; refreshed: number; markedMissing: number; clearedMissing: number;
  invalid: number; failedBatches: number; failure?: string; skipped?: 'NOT_CONFIGURED';
};

const before = (now: Date, ageMs: number) => new Date(now.getTime() - ageMs).toISOString();

export async function refreshYoutubeDescriptions(deps: YoutubeDescriptionRefreshDependencies, now: Date): Promise<YoutubeDescriptionRefreshResult> {
  // Expiry runs first so that retention holds whatever happens to the provider.
  const expired = await deps.repository.expire(before(now, DESCRIPTION_EXPIRE_AFTER_MS));
  const result: YoutubeDescriptionRefreshResult = { expired, due: 0, refreshed: 0, markedMissing: 0, clearedMissing: 0, invalid: 0, failedBatches: 0 };
  if (!deps.lookup) return { ...result, skipped: 'NOT_CONFIGURED' };
  const fetchedBefore = before(now, DESCRIPTION_REFRESH_AFTER_MS);
  const confirmedBefore = now.getTime() - DESCRIPTION_MISSING_CONFIRMATION_MS;
  const due = await deps.repository.due(fetchedBefore, DESCRIPTION_REFRESH_BATCH_SIZE * DESCRIPTION_REFRESH_BATCHES_PER_RUN);
  result.due = due.length;
  for (let start = 0; start < due.length; start += DESCRIPTION_REFRESH_BATCH_SIZE) {
    const batch = due.slice(start, start + DESCRIPTION_REFRESH_BATCH_SIZE);
    const response = await deps.lookup([...new Set(batch.map(row => row.youtubeVideoId))]);
    if ('failure' in response) {
      result.failedBatches++;
      result.failure = response.failure;
      if (response.stop) break;
      continue;
    }
    const changes: YoutubeDescriptionChange[] = [];
    for (const { videoId, youtubeVideoId, missingSince } of batch) {
      const description = response.videos.get(youtubeVideoId);
      if (description === null) result.invalid++;
      else if (description !== undefined) {
        changes.push({ kind: 'refresh', videoId, youtubeVideoId, description });
        result.refreshed++;
      } else if (!missingSince) {
        changes.push({ kind: 'mark_missing', videoId, youtubeVideoId });
        result.markedMissing++;
      } else if (Date.parse(missingSince) <= confirmedBefore) {
        changes.push({ kind: 'clear_missing', videoId, youtubeVideoId });
        result.clearedMissing++;
      }
    }
    await deps.repository.apply(changes, { now: now.toISOString(), fetchedBefore });
  }
  return result;
}
