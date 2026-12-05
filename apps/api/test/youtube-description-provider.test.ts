import { expect, it, vi } from 'vitest';
import { fetchYoutubeDescription } from '../src/integrations/youtube-description-provider';
const id = 'abcdefghijk';
const response = (description: unknown, videoId = id) => new Response(JSON.stringify({ videoId, description }));
it('uses the fixed provider origin, validated identity, private header and bounded timeout', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => response('講義 😀\n00:00 Intro\nhttps://example.test?a=1&b=2'));
  expect(await fetchYoutubeDescription(id, 'private-canary', fetcher)).toContain('講義 😀\n00:00');
  const [url, options] = fetcher.mock.calls[0];
  expect(url).toBeInstanceOf(URL);
  expect((url as URL).href).toBe('https://transcriptapi.com/api/v2/youtube/video/metadata?video_url=abcdefghijk');
  expect((url as URL).href).not.toContain('private-canary');
  expect(options).toMatchObject({ headers: { Authorization: 'Bearer private-canary' }, redirect: 'manual', signal: expect.any(AbortSignal) });
});
it('refuses invalid identities before sending a request', async () => {
  const fetcher = vi.fn<typeof fetch>();
  await expect(fetchYoutubeDescription('https://attacker.test', 'secret', fetcher)).rejects.toMatchObject({ code: 'INVALID_ID' });
  expect(fetcher).not.toHaveBeenCalled();
});
it.each([401, 403, 404, 429, 503])('returns only a safe code for HTTP %s and never retries a billable request inline', async status => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response('provider-body-private-canary', { status }));
  await expect(fetchYoutubeDescription(id, 'secret', fetcher)).rejects.toMatchObject({ code: `HTTP_${status}`, message: `HTTP_${status}` });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it.each([response('', 'other-video'), response(null), response('bad\u0000text'), response('\ud800'), new Response('not json')])('rejects mismatched, malformed and unrepresentable metadata', async invalid => {
  await expect(fetchYoutubeDescription(id, 'secret', async () => invalid)).rejects.toMatchObject({ code: 'INVALID_METADATA' });
});
it('rejects an oversized stream instead of buffering or silently truncating', async () => {
  await expect(fetchYoutubeDescription(id, 'secret', async () => new Response('x'.repeat(256 * 1024 + 1)))).rejects.toMatchObject({ code: 'RESPONSE_LIMIT' });
});
