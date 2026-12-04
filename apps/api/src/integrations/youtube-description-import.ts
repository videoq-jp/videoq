import { createYoutubeDescriptionRepository } from '../persistence/factory';
import { decryptUserSecret } from '../lib/secret-encryption';
import type { Bindings } from '../types/bindings';
import { fetchYoutubeDescription, YoutubeDescriptionImportError } from './youtube-description-provider';

/** Best effort after creation: only stable codes and internal video IDs reach operations logs. */
export async function importYoutubeDescription(env: Bindings, videoId: number, userId: string): Promise<void> {
  const report = (code: string) => console.info(JSON.stringify({ event: 'youtube_description_import', videoId, code }));
  try {
    const repository = await createYoutubeDescriptionRepository(env);
    const source = await repository.source(videoId, userId);
    if (!source) { report('MISSING_SOURCE'); return; }
    const key = env.TRANSCRIPTAPI_API_KEY?.trim() || (source.encryptedKey ? await decryptUserSecret(env, source.encryptedKey) : null);
    if (!key) { report('MISSING_KEY'); return; }
    const text = await fetchYoutubeDescription(source.youtubeVideoId, key);
    if (!text) { report('EMPTY'); return; }
    report((await repository.append(videoId, userId, source.youtubeVideoId, text)).toUpperCase());
  } catch (error) {
    report(error instanceof YoutubeDescriptionImportError ? error.code : 'IMPORT_FAILED');
  }
}
