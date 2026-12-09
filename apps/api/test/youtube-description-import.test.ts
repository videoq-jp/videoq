import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const repo = vi.hoisted(() => ({ source: vi.fn(), replace: vi.fn() }));
vi.mock('../src/persistence/factory', () => ({ createYoutubeDescriptionRepository: async () => repo }));
import { importYoutubeDescription } from '../src/integrations/youtube-description-import';
import type { Bindings } from '../src/types/bindings';
const env = { YOUTUBE_DATA_API_KEY: 'private-key-canary' } as Bindings;
const found = (description: string) => new Response(JSON.stringify({ kind: 'youtube#videoListResponse', items: [{ id: 'abcdefghijk', snippet: { description } }] }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'info').mockImplementation(() => {});
  repo.source.mockResolvedValue({ youtubeVideoId: 'abcdefghijk' });
  repo.replace.mockResolvedValue('replaced');
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it('replaces the description, records the fetch time and logs no content or secrets', async () => {
  vi.stubGlobal('fetch', async () => found('private-description-canary'));
  expect(await importYoutubeDescription(env, 1, 'owner')).toBe('imported');
  expect(repo.replace).toHaveBeenCalledWith(1, 'owner', 'abcdefghijk', 'private-description-canary', expect.stringMatching(/Z$/));
  expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toMatch(/private-key-canary|private-description-canary/);
});
it('also stores an empty original description', async () => {
  vi.stubGlobal('fetch', async () => found(''));
  expect(await importYoutubeDescription(env, 1, 'owner')).toBe('empty');
  expect(repo.replace).toHaveBeenCalledWith(1, 'owner', 'abcdefghijk', '', expect.any(String));
});
it('does not fetch a foreign video or without a service key', async () => {
  const fetcher = vi.fn<typeof fetch>(); vi.stubGlobal('fetch', fetcher);
  repo.source.mockResolvedValueOnce(null);
  await importYoutubeDescription(env, 1, 'foreign');
  expect(await importYoutubeDescription({} as Bindings, 1, 'owner')).toBe('unavailable');
  expect(fetcher).not.toHaveBeenCalled();
  expect(repo.replace).not.toHaveBeenCalled();
});
it('keeps the stored text for unavailable videos and provider, network or database failures', async () => {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ kind: 'youtube#videoListResponse', items: [] })));
  expect(await importYoutubeDescription(env, 1, 'owner')).toBe('unavailable');
  vi.stubGlobal('fetch', async () => new Response('private-body', { status: 403 }));
  expect(await importYoutubeDescription(env, 1, 'owner')).toBe('unavailable');
  vi.stubGlobal('fetch', async () => { throw new Error('private-url-and-key'); });
  expect(await importYoutubeDescription(env, 1, 'owner')).toBe('unavailable');
  repo.source.mockRejectedValueOnce(new Error('private-sql'));
  expect(await importYoutubeDescription(env, 1, 'owner')).toBe('unavailable');
  expect(repo.replace).not.toHaveBeenCalled();
  expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toMatch(/private-url|private-sql|private-body/);
});
it('returns an explicit size warning when the text cannot be stored in full', async () => {
  vi.stubGlobal('fetch', async () => found('x'.repeat(100_001)));
  expect(await importYoutubeDescription(env, 1, 'owner')).toBe('too_large');
  expect(repo.replace).not.toHaveBeenCalled();
});
