import { DESCRIPTION_REFRESH_BATCH_SIZE, validDescriptionVideoId } from '../domain/media/youtube-description';
import type { YoutubePublicationMetadata } from '../persistence/contracts/public-course-repository';
import { readBounded, YoutubeDescriptionImportError } from './youtube-description-provider';
import { readOptionalSecret } from '../lib/secret-binding';
import { createPublicCourseRepository } from '../persistence/factory';
import type { Bindings } from '../types/bindings';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * YouTube Data API v3 videos.list with `part=snippet,status`, keeping only the channel ID,
 * privacy status and embeddable flag that public-course eligibility needs (#2175), and the
 * Made for Kids status that decides whether an embed may be tracked (#2204).
 * Same transport rules as the description import: fixed origin, key in a header, no redirects.
 * A requested ID absent from the result is reported as `missing`.
 */
export async function fetchYoutubePublicationMetadata(videoIds: string[], key: string, fetcher: typeof fetch = fetch): Promise<YoutubePublicationMetadata[]> {
  const requested = [...new Set(videoIds)];
  if (!requested.length || requested.length > DESCRIPTION_REFRESH_BATCH_SIZE || !requested.every(validDescriptionVideoId)) {
    throw new YoutubeDescriptionImportError('INVALID_ID');
  }
  const url = new URL('https://www.googleapis.com/youtube/v3/videos');
  url.searchParams.set('part', 'snippet,status');
  url.searchParams.set('id', requested.join(','));
  url.searchParams.set('fields', 'kind,items(id,snippet/channelId,status/privacyStatus,status/embeddable,status/madeForKids)');
  let body: string;
  try {
    const response = await fetcher(url, { headers: { 'X-Goog-Api-Key': key, Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    if (!response.ok) {
      await response.body?.cancel();
      throw new YoutubeDescriptionImportError(`HTTP_${response.status}`);
    }
    body = await readBounded(response);
  } catch (error) {
    if (error instanceof YoutubeDescriptionImportError) throw error;
    throw new YoutubeDescriptionImportError('NETWORK');
  }
  let value: unknown;
  try { value = JSON.parse(body); } catch { throw new YoutubeDescriptionImportError('INVALID_METADATA'); }
  if (!isRecord(value) || value.kind !== 'youtube#videoListResponse' || !(value.items === undefined || Array.isArray(value.items))) {
    throw new YoutubeDescriptionImportError('INVALID_METADATA');
  }
  const found = new Map<string, YoutubePublicationMetadata>();
  for (const item of (value.items ?? []) as unknown[]) {
    if (!isRecord(item) || typeof item.id !== 'string' || !requested.includes(item.id)) throw new YoutubeDescriptionImportError('INVALID_METADATA');
    const snippet = isRecord(item.snippet) ? item.snippet : {};
    const status = isRecord(item.status) ? item.status : {};
    const channelId = typeof snippet.channelId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(snippet.channelId) ? snippet.channelId : null;
    const privacyStatus = typeof status.privacyStatus === 'string' && /^[a-z]{1,32}$/.test(status.privacyStatus) ? status.privacyStatus : null;
    found.set(item.id, {
      youtubeVideoId: item.id, missing: false, channelId,
      embeddable: typeof status.embeddable === 'boolean' ? status.embeddable : null, privacyStatus,
      madeForKids: typeof status.madeForKids === 'boolean' ? status.madeForKids : null,
    });
  }
  return requested.map(id => found.get(id) ?? { youtubeVideoId: id, missing: true, channelId: null, embeddable: null, privacyStatus: null, madeForKids: null });
}

/**
 * Best effort after a YouTube import (#2204): look up the new video's publication metadata,
 * including Made for Kids, so every embedded video has it. The daily refresh keeps it current.
 */
export async function recordYoutubePublicationMetadata(env: Bindings, youtubeVideoId: string): Promise<void> {
  try {
    const key = await readOptionalSecret(env.YOUTUBE_DATA_API_KEY);
    if (!key) return;
    const rows = await fetchYoutubePublicationMetadata([youtubeVideoId], key);
    await (await createPublicCourseRepository(env)).recordMetadata(rows, new Date().toISOString());
  } catch (error) {
    console.warn(JSON.stringify({ event: 'youtube_publication_metadata_failed', code: error instanceof YoutubeDescriptionImportError ? error.code : 'UNKNOWN' }));
  }
}
