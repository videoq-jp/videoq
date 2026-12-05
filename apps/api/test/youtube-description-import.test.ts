import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const repo = vi.hoisted(() => ({ source: vi.fn(), append: vi.fn() }));
vi.mock('../src/persistence/factory', () => ({ createYoutubeDescriptionRepository: async () => repo }));
import { importYoutubeDescription } from '../src/integrations/youtube-description-import';
import { encryptUserSecret } from '../src/lib/secret-encryption';
import type { Bindings } from '../src/types/bindings';
const env = { USER_SECRET_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' } as Bindings;
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'info').mockImplementation(() => {});
  repo.source.mockResolvedValue({ youtubeVideoId: 'abcdefghijk', encryptedKey: null });
  repo.append.mockResolvedValue('appended');
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it('decrypts the existing owner credential, appends, and logs no provider content or secrets', async () => {
  repo.source.mockResolvedValue({ youtubeVideoId: 'abcdefghijk', encryptedKey: await encryptUserSecret(env, 'private-key-canary') });
  const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ videoId: 'abcdefghijk', description: 'private-description-canary' })));
  vi.stubGlobal('fetch', fetcher);
  await importYoutubeDescription(env, 1, 'owner');
  expect(repo.source).toHaveBeenCalledWith(1, 'owner');
  expect(repo.append).toHaveBeenCalledWith(1, 'owner', 'abcdefghijk', 'private-description-canary');
  expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer private-key-canary' });
  expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toMatch(/private-key-canary|private-description-canary/);
});
it('supports a server-managed key without exposing it in URLs or responses', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ videoId: 'abcdefghijk', description: '' })));
  vi.stubGlobal('fetch', fetcher);
  await importYoutubeDescription({ ...env, TRANSCRIPTAPI_API_KEY: 'managed-key' }, 1, 'owner');
  expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer managed-key' });
  expect(repo.append).not.toHaveBeenCalled();
});
it('does not fetch a foreign video or a video without usable credentials', async () => {
  const fetcher = vi.fn<typeof fetch>(); vi.stubGlobal('fetch', fetcher);
  repo.source.mockResolvedValueOnce(null);
  await importYoutubeDescription(env, 1, 'foreign');
  await importYoutubeDescription(env, 1, 'owner');
  expect(fetcher).not.toHaveBeenCalled();
  expect(repo.append).not.toHaveBeenCalled();
});
it('contains credential, network and database failures so registration and captions can continue', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => { throw new Error('private-url-and-key'); });
  vi.stubGlobal('fetch', fetcher);
  const managed = { ...env, TRANSCRIPTAPI_API_KEY: 'secret' };
  await expect(importYoutubeDescription(managed, 1, 'owner')).resolves.toBe('unavailable');
  repo.source.mockRejectedValueOnce(new Error('private-sql'));
  await expect(importYoutubeDescription(managed, 1, 'owner')).resolves.toBe('unavailable');
  repo.source.mockResolvedValueOnce({ youtubeVideoId: 'abcdefghijk', encryptedKey: 'bad-envelope' });
  await expect(importYoutubeDescription(env, 1, 'owner')).resolves.toBe('unavailable');
  expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toMatch(/private-url|private-sql|bad-envelope/);
});

it('returns an explicit size warning when metadata could not be stored in full', async () => {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ videoId: 'abcdefghijk', description: 'Original' })));
  repo.append.mockResolvedValue('too_long');
  expect(await importYoutubeDescription({ ...env, TRANSCRIPTAPI_API_KEY: 'secret' }, 1, 'owner')).toBe('too_large');
});
