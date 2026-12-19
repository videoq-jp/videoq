import { publicCourseIndexingEnabled, publicCourseStage, type PublicCourseTier } from '@videoq/domain/public-course';
import { features } from '../lib/deployment';
import { createPublicCourseRepository } from '../persistence/factory';
import type { Bindings } from '../types/bindings';
import { getCourse } from './courses';

export type PublicCourseView = {
  course: NonNullable<Awaited<ReturnType<typeof getCourse>>>;
  tier: PublicCourseTier;
  indexable: boolean;
};

/**
 * What anyone may see of a public course (#2178). The owner's own text (course name and
 * description) is always shown. For a course with other people's videos, YouTube-sourced
 * descriptions are removed: VideoQ would otherwise republish third-party text it does not
 * have rights to (Copyright Act arts. 21, 23(1); plan §5.3). Transcripts are never included.
 */
export async function getPublicCourseView(env: Bindings, slug: string): Promise<PublicCourseView | null> {
  if (!features(env).youtube || publicCourseStage(env.PUBLIC_COURSES_STAGE) === 'off') return null;
  const repository = await createPublicCourseRepository(env);
  const access = await repository.resolvePublished(slug);
  if (!access) return null;
  const [course, facts] = await Promise.all([getCourse(env, access.courseId, access.ownerId), repository.facts(access.courseId, null)]);
  const current = facts?.current;
  if (!course || !current || current.status !== 'published') return null;
  const thirdParty = current.tier !== 'owner_verified';
  return {
    course: {
      ...course,
      access_role: 'public',
      share_slug: null,
      videos: course.videos?.map(video => ({ ...video, description: thirdParty ? '' : video.description })),
    },
    tier: current.tier,
    indexable: current.indexable && publicCourseIndexingEnabled(env.PUBLIC_COURSES_INDEXING),
  };
}

export async function publicCourseSitemap(env: Bindings) {
  if (!features(env).youtube || publicCourseStage(env.PUBLIC_COURSES_STAGE) === 'off' || !publicCourseIndexingEnabled(env.PUBLIC_COURSES_INDEXING)) return [];
  return (await createPublicCourseRepository(env)).indexable(5000);
}
