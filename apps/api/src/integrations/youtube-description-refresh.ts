import * as workflow from '../features/maintenance/youtube-description-refresh-service';
import { features } from '../lib/deployment';
import { readOptionalSecret } from '../lib/secret-binding';
import { createYoutubeDescriptionRepository } from '../persistence/factory';
import type { Bindings } from '../types/bindings';
import { fetchYoutubeDescriptions, YoutubeDescriptionImportError } from './youtube-description-provider';

/** A broken response or an unknown-video error concerns one batch, not the provider as a whole. */
const BATCH_ONLY_FAILURES = new Set(['INVALID_METADATA', 'RESPONSE_LIMIT', 'HTTP_404']);

async function lookup(ids: string[], key: string): Promise<workflow.YoutubeDescriptionLookup> {
  try {
    const found = await fetchYoutubeDescriptions(ids, key);
    return { videos: new Map([...found].map(([id, value]) => [id, 'description' in value ? value.description : null])) };
  } catch (error) {
    const failure = error instanceof YoutubeDescriptionImportError ? error.code : 'LOOKUP_FAILED';
    return { failure, stop: !BATCH_ONLY_FAILURES.has(failure) };
  }
}

export async function refreshYoutubeDescriptions(env: Bindings, now: Date) {
  const key = features(env).youtube ? await readOptionalSecret(env.YOUTUBE_DATA_API_KEY) : undefined;
  const result = await workflow.refreshYoutubeDescriptions({
    repository: await createYoutubeDescriptionRepository(env),
    lookup: key ? ids => lookup(ids, key) : undefined,
    // Off unless explicitly enabled: it can overwrite text typed before #1961.
    backfill: env.YOUTUBE_DESCRIPTION_BACKFILL === 'true',
  }, now);
  // Provider failures are retried by the next run, so they warn without failing maintenance.
  if (result.failure) console.error(JSON.stringify({ event: 'youtube_description_refresh_failed', code: result.failure, failedBatches: result.failedBatches }));
  return result;
}
