import { expect } from 'vitest';
import type {
  YoutubeImportRepository,
  YoutubeTranscriptCacheRepository,
} from '../../src/persistence/contracts/youtube-import-repository';

export const PERIOD = '2026-12-01T00:00:00.000Z';
export const DAY = '2026-12-19T00:00:00.000Z';
const noCaps = { daily: null, monthly: null };
const reservation = (userId: string, limit: number | null, caps: { daily: number | null; monthly: number | null } = noCaps) =>
  ({ userId, youtubeVideoId: 'abcdefghijk', allowance: 'plan' as const, limit, periodStart: PERIOD, dayStart: DAY, caps });

/** Shared D1/PostgreSQL behavior for the import ledger (#2174). */
export async function youtubeImportContract(repository: YoutubeImportRepository) {
  expect(await repository.plan('owner')).toEqual({ planCode: 'basic', subscriptionStatus: 'active', role: 'user', quotaSource: 'plan' });
  expect(await repository.plan('missing')).toBeNull();

  const first = await repository.reserve(reservation('owner', 2));
  const second = await repository.reserve(reservation('owner', 2));
  expect(first).toHaveProperty('id');
  expect(second).toHaveProperty('id');
  expect(await repository.reserve(reservation('owner', 2))).toEqual({ refused: 'user_limit' });
  expect(await repository.used('owner', 'plan', PERIOD)).toBe(2);
  expect(await repository.used('owner', 'public', PERIOD)).toBe(0);
  // Imports before the period do not count.
  expect(await repository.used('owner', 'plan', '2027-01-01T00:00:00.000Z')).toBe(0);

  // Releasing an admission restores one import.
  await repository.release((second as { id: number }).id);
  expect(await repository.used('owner', 'plan', PERIOD)).toBe(1);
  expect(await repository.reserve(reservation('owner', 2))).toHaveProperty('id');

  // Operator-wide caps count every user's imports.
  expect(await repository.reserve(reservation('other', 10, { daily: 2, monthly: null }))).toEqual({ refused: 'global_daily' });
  expect(await repository.reserve(reservation('other', 10, { daily: null, monthly: 2 }))).toEqual({ refused: 'global_monthly' });
  expect(await repository.reserve(reservation('other', 10, { daily: 3, monthly: 3 }))).toHaveProperty('id');
  expect(await repository.used('other', 'plan', PERIOD)).toBe(1);

  // No personal limit (#2196): admitted beyond any plan limit, but the operator-wide caps still apply.
  for (let i = 0; i < 3; i += 1) expect(await repository.reserve(reservation('owner', null))).toHaveProperty('id');
  expect(await repository.reserve(reservation('owner', null, { daily: 5, monthly: null }))).toEqual({ refused: 'global_daily' });
}

export async function youtubeImportConcurrencyContract(repository: YoutubeImportRepository) {
  const results = await Promise.all(Array.from({ length: 8 }, () => repository.reserve(reservation('owner', 3))));
  expect(results.filter(result => 'id' in result)).toHaveLength(3);
  expect(await repository.used('owner', 'plan', PERIOD)).toBe(3);
}

export async function youtubeTranscriptCacheContract(repository: YoutubeTranscriptCacheRepository) {
  const fresh = '2000-01-01T00:00:00.000Z';
  expect(await repository.get('abcdefghijk', fresh)).toBeNull();
  await repository.put('abcdefghijk', { transcript: '1\n00:00:00,000 --> 00:00:01,000\n日本語\n', durationSeconds: 61 });
  expect(await repository.get('abcdefghijk', fresh)).toEqual({ transcript: '1\n00:00:00,000 --> 00:00:01,000\n日本語\n', durationSeconds: 61 });
  await repository.put('abcdefghijk', { transcript: 'updated', durationSeconds: 62 });
  expect(await repository.get('abcdefghijk', fresh)).toEqual({ transcript: 'updated', durationSeconds: 62 });
  // An entry fetched before the freshness limit is not reused.
  expect(await repository.get('abcdefghijk', '2999-01-01T00:00:00.000Z')).toBeNull();
}
