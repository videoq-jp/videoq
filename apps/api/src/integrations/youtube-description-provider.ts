import { validDescriptionVideoId, validateYoutubeDescription, MAX_DESCRIPTION_CHARACTERS } from '../domain/media/youtube-description';

export class YoutubeDescriptionImportError extends Error {
  constructor(readonly code: string) { super(code); }
}
const MAX_RESPONSE_BYTES = 256 * 1024;
/** Fixed provider origin, no redirects and no caller-supplied URL. One bounded request. */
export async function fetchYoutubeDescription(videoId: string, key: string, fetcher: typeof fetch = fetch): Promise<string> {
  if (!validDescriptionVideoId(videoId)) throw new YoutubeDescriptionImportError('INVALID_ID');
  const url = new URL('https://transcriptapi.com/api/v2/youtube/video/metadata');
  url.searchParams.set('video_url', videoId);
  const response = await fetcher(url, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
  if (!response.ok) {
    await response.body?.cancel();
    throw new YoutubeDescriptionImportError(`HTTP_${response.status}`);
  }
  if (!response.body) throw new YoutubeDescriptionImportError('INVALID_METADATA');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
  let bytes = 0, body = '';
  try {
    while (true) {
      const chunk: { done: boolean; value?: unknown } = await reader.read();
      if (chunk.done) break;
      const value = chunk.value;
      if (!(value instanceof Uint8Array)) throw new YoutubeDescriptionImportError('INVALID_METADATA');
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new YoutubeDescriptionImportError('RESPONSE_LIMIT');
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    const value: unknown = JSON.parse(body);
    if (!value || typeof value !== 'object' || !('videoId' in value) || value.videoId !== videoId || !('description' in value)) throw new Error();
    if (typeof value.description === 'string' && Array.from(value.description).length > MAX_DESCRIPTION_CHARACTERS) throw new YoutubeDescriptionImportError('DESCRIPTION_LIMIT');
    return validateYoutubeDescription(value.description);
  } catch (error) {
    if (error instanceof YoutubeDescriptionImportError) throw error;
    throw new YoutubeDescriptionImportError('INVALID_METADATA');
  } finally { reader.releaseLock(); }
}
