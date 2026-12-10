import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const repo = vi.hoisted(() => ({ expire: vi.fn(), due: vi.fn(), pending: vi.fn(), unfetched: vi.fn(), apply: vi.fn() }));
vi.mock('../src/persistence/factory', () => ({ createYoutubeDescriptionRepository: async () => repo }));
import { refreshYoutubeDescriptions } from '../src/integrations/youtube-description-refresh';
import type { Bindings } from '../src/types/bindings';

const env = { YOUTUBE_DATA_API_KEY: 'private-key-canary', DEPLOYMENT_EDITION: 'cloud' } as Bindings;
const now = new Date('2026-12-30T03:17:00.000Z');
const due = (count: number) => Array.from({ length: count }, (_, index) => ({ videoId: index + 1, youtubeVideoId: `v${String(index).padStart(10, '0')}`, missingSince: null }));
const list = (ids: string[]) => new Response(JSON.stringify({ kind: 'youtube#videoListResponse', items: ids.map(id => ({ id, snippet: { description: 'private-description-canary' } })) }));
const requested = (input: unknown) => (input as URL).searchParams.get('id')!.split(',');
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  repo.expire.mockResolvedValue(0);
  repo.due.mockResolvedValue(due(120));
  repo.pending.mockResolvedValue([]);
  repo.unfetched.mockResolvedValue([]);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('batches at most 50 IDs and bounds the rows taken in one run', async () => {
  const fetcher = vi.fn<typeof fetch>(async input => list(requested(input)));
  vi.stubGlobal('fetch', fetcher);
  expect(await refreshYoutubeDescriptions(env, now)).toMatchObject({ due: 120, refreshed: 120, failedBatches: 0 });
  expect(fetcher.mock.calls.map(([input]) => requested(input).length)).toEqual([50, 50, 20]);
  expect(repo.due).toHaveBeenCalledWith('2026-12-06T03:17:00.000Z', 1000);
  expect(repo.expire).toHaveBeenCalledWith('2026-12-02T03:17:00.000Z');
});

it.each([400, 403, 429, 503])('stops after HTTP %s without changing rows or logging secrets', async status => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response('private-body-canary', { status }));
  vi.stubGlobal('fetch', fetcher);
  expect(await refreshYoutubeDescriptions(env, now)).toMatchObject({ failure: `HTTP_${status}`, failedBatches: 1, refreshed: 0 });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(repo.apply).not.toHaveBeenCalled();
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/private-/);
});

it('skips one malformed batch without marking its videos missing', async () => {
  let calls = 0;
  vi.stubGlobal('fetch', async (input: URL) => ++calls === 1 ? new Response('{}') : list(requested(input)));
  expect(await refreshYoutubeDescriptions(env, now)).toMatchObject({ failure: 'INVALID_METADATA', failedBatches: 1, refreshed: 70, markedMissing: 0 });
  expect(repo.apply).toHaveBeenCalledTimes(2);
});

it.each([
  { ...env, YOUTUBE_DATA_API_KEY: undefined },
  { ...env, DEPLOYMENT_EDITION: 'onprem' as const },
  { ...env, YOUTUBE_DATA_API_KEY: { get: async () => { throw new Error('secret not found'); } } },
])('still expires without a usable provider', async current => {
  const fetcher = vi.fn<typeof fetch>(); vi.stubGlobal('fetch', fetcher);
  repo.expire.mockResolvedValue(3);
  expect(await refreshYoutubeDescriptions(current, now)).toMatchObject({ expired: 3, skipped: 'NOT_CONFIGURED' });
  expect(repo.due).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});

it.each([undefined, 'false', '1', 'TRUE'])('never reads never-fetched rows unless the backfill is exactly "true" (%s)', async setting => {
  vi.stubGlobal('fetch', async (input: URL) => list(requested(input)));
  await refreshYoutubeDescriptions({ ...env, YOUTUBE_DESCRIPTION_BACKFILL: setting }, now);
  expect(repo.unfetched).not.toHaveBeenCalled();
});

it('backfills only with the requests the due rows leave unused', async () => {
  const fetcher = vi.fn<typeof fetch>(async input => list(requested(input)));
  vi.stubGlobal('fetch', fetcher);
  repo.unfetched.mockImplementation(async (limit: number) => due(limit).map(row => ({ ...row, videoId: row.videoId + 1000 })));
  expect(await refreshYoutubeDescriptions({ ...env, YOUTUBE_DESCRIPTION_BACKFILL: 'true' }, now)).toMatchObject({ due: 120, backfill: 850 });
  expect(repo.unfetched).toHaveBeenCalledWith(850);
  expect(fetcher).toHaveBeenCalledTimes(20);
});

it('gives first fetches the spare requests before the backfill', async () => {
  const fetcher = vi.fn<typeof fetch>(async input => list(requested(input)));
  vi.stubGlobal('fetch', fetcher);
  repo.pending.mockResolvedValue(due(60).map(row => ({ ...row, videoId: row.videoId + 500 })));
  repo.unfetched.mockImplementation(async (limit: number) => due(limit).map(row => ({ ...row, videoId: row.videoId + 1000 })));
  expect(await refreshYoutubeDescriptions({ ...env, YOUTUBE_DESCRIPTION_BACKFILL: 'true' }, now)).toMatchObject({ due: 120, pending: 60, backfill: 750 });
  expect(repo.pending).toHaveBeenCalledWith(850);
  expect(fetcher).toHaveBeenCalledTimes(20);
});

it('stays within 30 days when daily runs start slightly early and one is missed', async () => {
  vi.stubGlobal('fetch', async (input: URL) => list(requested(input)));
  const day = 86_400_000;
  const fetchedAt = Date.parse('2026-12-01T03:17:05.000Z');
  // The run 28 days later starts three seconds early and the following one is lost.
  const run = new Date(fetchedAt + 30 * day - 8_000);
  await refreshYoutubeDescriptions(env, run);
  expect(Date.parse(repo.expire.mock.calls[0][0])).toBeGreaterThan(fetchedAt);
  expect(run.getTime() - fetchedAt).toBeLessThan(30 * day);
});

it('uses a Secrets Store binding like a string secret', async () => {
  const fetcher = vi.fn<typeof fetch>(async input => list(requested(input)));
  vi.stubGlobal('fetch', fetcher);
  repo.due.mockResolvedValue(due(3));
  expect(await refreshYoutubeDescriptions({ ...env, YOUTUBE_DATA_API_KEY: { get: async () => 'store-key-canary' } }, now)).toMatchObject({ refreshed: 3 });
  expect(new Headers(fetcher.mock.calls[0][1]?.headers).get('x-goog-api-key')).toBe('store-key-canary');
});
