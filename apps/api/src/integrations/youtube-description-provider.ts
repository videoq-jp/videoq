import { DESCRIPTION_REFRESH_BATCH_SIZE, MAX_DESCRIPTION_CHARACTERS, validDescriptionVideoId, validateYoutubeDescription } from '../domain/media/youtube-description';

export class YoutubeDescriptionImportError extends Error {
  constructor(readonly code: string) { super(code); }
}
/** Bounds a full batch of snippets (title, original and localized text, tags, thumbnails). */
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
export type FetchedYoutubeDescription = { description: string } | { error: 'DESCRIPTION_LIMIT' | 'INVALID_METADATA' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function readBounded(response: Response): Promise<string> {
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
    return body + decoder.decode();
  } finally { reader.releaseLock(); }
}

/**
 * YouTube Data API v3 videos.list. Reads `snippet.description` (the creator's
 * default language), never `snippet.localized`. Fixed origin, no redirects, the
 * key only in a header, one bounded request. A requested ID that is absent from
 * the result is unavailable (deleted, private or unknown).
 */
export async function fetchYoutubeDescriptions(videoIds: string[], key: string, fetcher: typeof fetch = fetch): Promise<Map<string, FetchedYoutubeDescription>> {
  const requested = new Set(videoIds);
  if (!requested.size || requested.size > DESCRIPTION_REFRESH_BATCH_SIZE || ![...requested].every(validDescriptionVideoId)) {
    throw new YoutubeDescriptionImportError('INVALID_ID');
  }
  const url = new URL('https://www.googleapis.com/youtube/v3/videos');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('id', [...requested].join(','));
  let response: Response, body: string;
  try {
    response = await fetcher(url, { headers: { 'X-Goog-Api-Key': key, Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    if (!response.ok) {
      await response.body?.cancel();
      throw new YoutubeDescriptionImportError(`HTTP_${response.status}`);
    }
    body = await readBounded(response);
  } catch (error) {
    // Transport messages can repeat request details; keep only a stable code.
    if (error instanceof YoutubeDescriptionImportError) throw error;
    throw new YoutubeDescriptionImportError('NETWORK');
  }
  try {
    const value: unknown = JSON.parse(body);
    if (!isRecord(value) || value.kind !== 'youtube#videoListResponse' || !Array.isArray(value.items)) throw new Error();
    const result = new Map<string, FetchedYoutubeDescription>();
    for (const item of value.items as unknown[]) {
      if (!isRecord(item) || typeof item.id !== 'string' || !requested.has(item.id) || result.has(item.id) || !isRecord(item.snippet)) throw new Error();
      const text = item.snippet.description;
      if (typeof text === 'string' && Array.from(text).length > MAX_DESCRIPTION_CHARACTERS) result.set(item.id, { error: 'DESCRIPTION_LIMIT' });
      else {
        try { result.set(item.id, { description: validateYoutubeDescription(text) }); }
        catch { result.set(item.id, { error: 'INVALID_METADATA' }); }
      }
    }
    return result;
  } catch {
    throw new YoutubeDescriptionImportError('INVALID_METADATA');
  }
}
