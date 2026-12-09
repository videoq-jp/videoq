import { expect } from 'vitest';
import { refreshYoutubeDescriptions, type YoutubeDescriptionLookup } from '../../src/features/maintenance/youtube-description-refresh-service';
import type { YoutubeDescriptionRepository } from '../../src/persistence/contracts/youtube-description-repository';

export const NOW = new Date('2026-12-30T03:17:00.000Z');
const DAY = 86_400_000;
export const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
/** id, source type, YouTube ID, description, fetched days ago (null: never). */
export const rows = [
  [1, 'youtube', 'legacy00001', 'typed by the owner', null],
  [2, 'youtube', 'fresh000001', 'fresh', 10],
  [3, 'youtube', 'present0001', 'old text', 26],
  [4, 'youtube', 'gone0000001', 'removed upstream', 26],
  [5, 'youtube', 'expired0001', 'too old', 29.5],
  [6, 'uploaded', '', 'uploaded notes', null],
] as const;

/** Shared D1/PostgreSQL retention behaviour. */
export async function youtubeDescriptionContract(repository: YoutubeDescriptionRepository, read: () => Promise<Record<number, string>>) {
  const untouched = { 1: 'typed by the owner', 2: 'fresh', 6: 'uploaded notes' };

  // No key: only the expired Data API row is cleared.
  expect(await refreshYoutubeDescriptions({ repository }, NOW)).toMatchObject({ expired: 1, skipped: 'NOT_CONFIGURED' });
  const afterExpiry = { ...untouched, 3: 'old text', 4: 'removed upstream', 5: '' };
  expect(await read()).toEqual(afterExpiry);

  // A provider failure changes nothing.
  const failing = async (): Promise<YoutubeDescriptionLookup> => ({ failure: 'HTTP_403', stop: true });
  expect(await refreshYoutubeDescriptions({ repository, lookup: failing }, NOW)).toMatchObject({ expired: 0, due: 3, failedBatches: 1, failure: 'HTTP_403' });
  expect(await read()).toEqual(afterExpiry);

  // A single response that omits every video only records the observation.
  const empty = async (): Promise<YoutubeDescriptionLookup> => ({ videos: new Map() });
  expect(await refreshYoutubeDescriptions({ repository, lookup: empty }, NOW)).toMatchObject({ markedMissing: 3, clearedMissing: 0 });
  expect(await refreshYoutubeDescriptions({ repository, lookup: empty }, NOW)).toMatchObject({ markedMissing: 0, clearedMissing: 0 });
  expect(await read()).toEqual(afterExpiry);

  // The next day: returned videos are replaced, confirmed absences are cleared.
  const tomorrow = new Date(NOW.getTime() + DAY);
  const asked: string[][] = [];
  const lookup = async (ids: string[]): Promise<YoutubeDescriptionLookup> => {
    asked.push(ids);
    return { videos: new Map([['present0001', 'new text'], ['expired0001', 'back again']]) };
  };
  expect(await refreshYoutubeDescriptions({ repository, lookup }, tomorrow)).toMatchObject({ due: 3, refreshed: 2, clearedMissing: 1 });
  expect(asked).toEqual([['expired0001', 'present0001', 'gone0000001']]);
  const refreshed = { ...untouched, 3: 'new text', 4: '', 5: 'back again' };
  expect(await read()).toEqual(refreshed);

  // Running again, or applying decisions from an overlapping stale run, is harmless.
  expect(await refreshYoutubeDescriptions({ repository, lookup }, tomorrow)).toMatchObject({ expired: 0, due: 0 });
  await repository.apply([{ kind: 'clear_missing', videoId: 3, youtubeVideoId: 'present0001' }],
    { now: tomorrow.toISOString(), fetchedBefore: daysAgo(24) });
  expect(await read()).toEqual(refreshed);

  // Registration replaces the text, scoped to the owner and the same source video.
  expect(await repository.replace(1, 'other', 'legacy00001', 'x', NOW.toISOString())).toBe('missing');
  expect(await repository.replace(1, 'owner', 'different01', 'x', NOW.toISOString())).toBe('missing');
  expect(await repository.replace(6, 'owner', '', 'x', NOW.toISOString())).toBe('missing');
  expect(await repository.replace(2, 'owner', 'fresh000001', 'replaced', NOW.toISOString())).toBe('replaced');
  expect(await read()).toEqual({ ...refreshed, 2: 'replaced' });
}
