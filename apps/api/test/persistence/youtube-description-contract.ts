import { readFileSync } from 'node:fs';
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

/** id, YouTube ID, description, awaiting a first fetch since (days ago; null: legacy row). */
export const pendingRows = [
  [1, 'waiting0001', '', 3],
  [2, 'private0001', '', 5],
  [3, 'legacy00001', '', null],
  [4, 'typed000001', 'typed by the owner', null],
] as const;

/** Shared D1/PostgreSQL first fetch of system-owned Descriptions, without the backfill. */
export async function youtubeDescriptionPendingContract(repository: YoutubeDescriptionRepository, read: () => Promise<Record<number, string>>) {
  const original = { 1: '', 2: '', 3: '', 4: 'typed by the owner' };
  const failing = async (): Promise<YoutubeDescriptionLookup> => ({ failure: 'HTTP_403', stop: true });
  expect(await refreshYoutubeDescriptions({ repository, lookup: failing }, NOW)).toMatchObject({ pending: 2, failedBatches: 1 });
  expect((await repository.pending(10)).map(row => row.videoId)).toEqual([2, 1]);

  // A batch-only failure or an absent video moves the row back without clearing or giving up.
  const malformed = async (): Promise<YoutubeDescriptionLookup> => ({ failure: 'INVALID_METADATA', stop: false });
  expect(await refreshYoutubeDescriptions({ repository, lookup: malformed }, NOW)).toMatchObject({ pending: 2, failedBatches: 1 });
  expect(await read()).toEqual(original);

  const asked: string[][] = [];
  const lookup = async (ids: string[]): Promise<YoutubeDescriptionLookup> => {
    asked.push(ids);
    return { videos: new Map(ids.includes('waiting0001') ? [['waiting0001', 'original text']] : []) };
  };
  const tomorrow = new Date(NOW.getTime() + DAY);
  expect(await refreshYoutubeDescriptions({ repository, lookup }, tomorrow))
    .toMatchObject({ pending: 2, refreshed: 1, markedMissing: 0, clearedMissing: 0, backfill: 0 });
  expect(await read()).toEqual({ ...original, 1: 'original text' });
  // Rows from before this change are never requested; the absent video stays queued.
  expect(asked.flat().sort()).toEqual(['private0001', 'waiting0001']);
  expect((await repository.pending(10)).map(row => row.videoId)).toEqual([2]);
  // The backfill sees only the legacy rows.
  expect((await repository.unfetched(10)).map(row => row.videoId)).toEqual([3, 4]);
}

export const backfillRows = [
  [1, 'youtube', 'legacy00001', 'typed by the owner', null],
  [2, 'youtube', 'gone0000001', 'translated text', null],
  [3, 'youtube', 'bad id', 'unusable identity', null],
  [4, 'uploaded', '', 'uploaded notes', null],
] as const;

/** Shared D1/PostgreSQL opt-in backfill behaviour (#1963). */
export async function youtubeDescriptionBackfillContract(repository: YoutubeDescriptionRepository, read: () => Promise<Record<number, string>>) {
  const original = { 1: 'typed by the owner', 2: 'translated text', 3: 'unusable identity', 4: 'uploaded notes' };
  const asked: string[][] = [];
  const lookup = async (ids: string[]): Promise<YoutubeDescriptionLookup> => {
    asked.push(ids);
    return { videos: new Map(ids.includes('legacy00001') ? [['legacy00001', 'original text']] : []) };
  };

  // Off by default: nothing is requested or changed.
  expect(await refreshYoutubeDescriptions({ repository, lookup }, NOW)).toMatchObject({ due: 0, backfill: 0 });
  expect(asked).toEqual([]);
  expect(await read()).toEqual(original);

  // A provider failure leaves every row for the next run.
  const failing = async (): Promise<YoutubeDescriptionLookup> => ({ failure: 'HTTP_403', stop: true });
  expect(await refreshYoutubeDescriptions({ repository, lookup: failing, backfill: true }, NOW)).toMatchObject({ backfill: 2, failedBatches: 1 });
  expect(await read()).toEqual(original);

  expect(await refreshYoutubeDescriptions({ repository, lookup, backfill: true }, NOW))
    .toMatchObject({ backfill: 2, refreshed: 1, markedMissing: 1, clearedMissing: 0 });
  expect(asked).toEqual([['legacy00001', 'gone0000001']]);
  expect(await read()).toEqual({ ...original, 1: 'original text' });

  // Resumes with only the remaining row and clears it once the absence is confirmed.
  const tomorrow = new Date(NOW.getTime() + DAY);
  expect(await refreshYoutubeDescriptions({ repository, lookup, backfill: true }, tomorrow))
    .toMatchObject({ backfill: 1, clearedMissing: 1 });
  expect(await read()).toEqual({ ...original, 1: 'original text', 2: '' });
  expect(await refreshYoutubeDescriptions({ repository, lookup, backfill: true }, tomorrow)).toMatchObject({ backfill: 0 });

  // A stale backfill decision cannot overwrite a row that has since been fetched.
  await repository.apply([{ kind: 'refresh', videoId: 1, youtubeVideoId: 'legacy00001', description: 'stale' }],
    { now: tomorrow.toISOString(), fetchedBefore: null });
  expect((await read())[1]).toBe('original text');
}

const separator = (id: string) => `\n\n--- YouTube: https://www.youtube.com/watch?v=${id} ---\n\n`;
/** id, source type, YouTube ID, description, uploaded at, LMS managed, fetched at. */
export const categoryRows = [
  [1, 'youtube', 'a_bcdefghij', '', '2026-12-07T00:00:00.000Z', false, null],
  [2, 'youtube', 'a_bcdefghij', `typed${separator('a_bcdefghij')}imported`, '2026-12-07T00:00:00.000Z', false, null],
  [3, 'youtube', 'a_bcdefghij', 'before any import existed', '2026-12-01T00:00:00.000Z', false, null],
  [4, 'youtube', 'a_bcdefghij', 'edited in the LMS', '2026-12-07T00:00:00.000Z', true, null],
  [5, 'youtube', 'a_bcdefghij', 'either origin', '2026-12-07T00:00:00.000Z', false, null],
  [6, 'youtube', 'a_bcdefghij', 'already refreshed', '2026-12-07T00:00:00.000Z', false, '2026-12-08T00:00:00.000Z'],
  [7, 'uploaded', '', 'uploaded notes', '2026-12-07T00:00:00.000Z', false, null],
] as const;
export const categoryCounts = { data_api: 1, empty: 1, imported_or_manual: 1, manual_and_imported: 1, manual_only: 2 };
export const categoryQuery = (): string => String(readFileSync(new URL('../../scripts/youtube-description-categories.sql', import.meta.url), 'utf8'));
