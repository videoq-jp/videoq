import { publicCourseIndexingEnabled, publicCoursePerOwnerLimit, publicCourseStage, youtubeChannelVerifiedSince } from '@videoq/domain/public-course';
import { createPublicCourseService } from '../features/public-courses/service';
import { features } from '../lib/deployment';
import { readOptionalSecret } from '../lib/secret-binding';
import { createPublicCourseRepository } from '../persistence/factory';
import type { Bindings } from '../types/bindings';
import { fetchYoutubePublicationMetadata } from './youtube-publication-metadata';

/** Public courses exist only where YouTube imports do (the cloud edition). */
export async function publicCourseService(env: Bindings) {
  const stage = features(env).youtube ? publicCourseStage(env.PUBLIC_COURSES_STAGE) : 'off';
  const key = await readOptionalSecret(env.YOUTUBE_DATA_API_KEY);
  const repository = await createPublicCourseRepository(env);
  return createPublicCourseService({
    repository,
    stage,
    indexingEnabled: publicCourseIndexingEnabled(env.PUBLIC_COURSES_INDEXING),
    perOwnerLimit: publicCoursePerOwnerLimit(env.PUBLIC_COURSES_PER_OWNER_LIMIT),
    fetchMetadata: key ? ids => fetchYoutubePublicationMetadata(ids, key) : undefined,
    verifiedChannels: async ownerId => (await repository.verifiedChannels(ownerId, youtubeChannelVerifiedSince(new Date()))).map(channel => channel.channelId),
    now: () => new Date(),
  });
}

export async function publicCourseModerationService(env: Bindings) {
  const { createPublicCourseModerationService } = await import('../features/public-courses/moderation-service');
  const { createPublicCourseModerationRepository } = await import('../persistence/factory');
  return createPublicCourseModerationService({
    moderation: await createPublicCourseModerationRepository(env),
    courses: await createPublicCourseRepository(env),
  });
}
