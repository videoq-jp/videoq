import type { YoutubeDescriptionImportStatus } from '../domain/media/youtube-description';
import { createYoutubeDescriptionRepository } from '../persistence/factory';
import { readOptionalSecret } from '../lib/secret-binding';
import type { Bindings } from '../types/bindings';
import { fetchYoutubeDescriptions, YoutubeDescriptionImportError } from './youtube-description-provider';

/** Best effort after creation: only stable codes and internal video IDs reach operations logs. */
export async function importYoutubeDescription(env: Bindings, videoId: number, userId: string): Promise<YoutubeDescriptionImportStatus> {
  const report = (code: string) => console.info(JSON.stringify({ event: 'youtube_description_import', videoId, code }));
  try {
    const key = await readOptionalSecret(env.YOUTUBE_DATA_API_KEY);
    if (!key) { report('MISSING_KEY'); return 'unavailable'; }
    const repository = await createYoutubeDescriptionRepository(env);
    const source = await repository.source(videoId, userId);
    if (!source) { report('MISSING_SOURCE'); return 'unavailable'; }
    const found = (await fetchYoutubeDescriptions([source.youtubeVideoId], key)).get(source.youtubeVideoId);
    if (!found) { report('UNAVAILABLE_VIDEO'); return 'unavailable'; }
    if ('error' in found) { report(found.error); return found.error === 'DESCRIPTION_LIMIT' ? 'too_large' : 'unavailable'; }
    const outcome = await repository.replace(videoId, userId, source.youtubeVideoId, found.description, new Date().toISOString());
    report(outcome.toUpperCase());
    return outcome === 'missing' ? 'unavailable' : found.description ? 'imported' : 'empty';
  } catch (error) {
    report(error instanceof YoutubeDescriptionImportError ? error.code : 'IMPORT_FAILED');
    return error instanceof YoutubeDescriptionImportError && error.code === 'RESPONSE_LIMIT' ? 'too_large' : 'unavailable';
  }
}
