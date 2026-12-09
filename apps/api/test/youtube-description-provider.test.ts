import { expect, it, vi } from 'vitest';
import { fetchYoutubeDescriptions } from '../src/integrations/youtube-description-provider';
const id = 'abcdefghijk';
const item = (description: unknown, videoId = id) => ({ id: videoId, snippet: { description, localized: { description: 'translated' } } });
const response = (...items: unknown[]) => new Response(JSON.stringify({ kind: 'youtube#videoListResponse', items }));
it('reads the original snippet description from the fixed origin with the key only in a header', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => response(item('講義 😀\n00:00 Intro\nhttps://example.test?a=1&b=2')));
  const result = await fetchYoutubeDescriptions([id, 'zzzzzzzzzzz'], 'private-canary', fetcher);
  expect([...result]).toEqual([[id, { description: '講義 😀\n00:00 Intro\nhttps://example.test?a=1&b=2' }]]);
  const [url, options] = fetcher.mock.calls[0];
  expect((url as URL).href).toBe('https://www.googleapis.com/youtube/v3/videos?part=snippet&id=abcdefghijk%2Czzzzzzzzzzz');
  expect((url as URL).href).not.toContain('private-canary');
  expect(options).toMatchObject({ headers: { 'X-Goog-Api-Key': 'private-canary' }, redirect: 'manual', signal: expect.any(AbortSignal) });
});
it.each([[['https://attacker.test']], [[]], [Array.from({ length: 51 }, (_, index) => `v${String(index).padStart(10, '0')}`)]])('refuses invalid or oversized identity lists before sending', async ids => {
  const fetcher = vi.fn<typeof fetch>();
  await expect(fetchYoutubeDescriptions(ids, 'secret', fetcher)).rejects.toMatchObject({ code: 'INVALID_ID' });
  expect(fetcher).not.toHaveBeenCalled();
});
it.each([400, 401, 403, 404, 429, 503])('returns only a safe code for HTTP %s without an inline retry', async status => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response('provider-body-private-canary', { status }));
  await expect(fetchYoutubeDescriptions([id], 'secret', fetcher)).rejects.toMatchObject({ code: `HTTP_${status}`, message: `HTTP_${status}` });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it('hides transport error details', async () => {
  await expect(fetchYoutubeDescriptions([id], 'secret', async () => { throw new Error('private-key-canary'); }))
    .rejects.toMatchObject({ code: 'NETWORK', message: 'NETWORK' });
});
it.each([
  new Response('not json'), new Response('{}'), new Response(JSON.stringify({ kind: 'youtube#videoListResponse' })),
  response(item('x', 'otherVideo1')), response(item('x'), item('x')), response({ id }),
])('rejects a mismatched or malformed response as a whole', async invalid => {
  await expect(fetchYoutubeDescriptions([id], 'secret', async () => invalid)).rejects.toMatchObject({ code: 'INVALID_METADATA' });
});
it.each([[null, 'INVALID_METADATA'], ['bad\u0000text', 'INVALID_METADATA'], ['\ud800', 'INVALID_METADATA'], ['x'.repeat(100_001), 'DESCRIPTION_LIMIT']])('flags unrepresentable text per video instead of truncating', async (text, error) => {
  expect((await fetchYoutubeDescriptions([id], 'secret', async () => response(item(text)))).get(id)).toEqual({ error });
});
it('rejects an oversized stream instead of buffering it', async () => {
  await expect(fetchYoutubeDescriptions([id], 'secret', async () => new Response('x'.repeat(2 * 1024 * 1024 + 1)))).rejects.toMatchObject({ code: 'RESPONSE_LIMIT' });
});
