import { Hono } from 'hono';
import { normalizePublicCourseSlug } from '@videoq/domain/public-course';
import { getPublicCourseView, publicCourseSitemap } from '../../integrations/public-course-view';
import { toErrorBody } from '../../shared/errors';
import type { AppEnv } from '../../types/bindings';

/**
 * Read-only data for server-rendering public course pages and their sitemap (#2178).
 * Only fields that may appear on a public page are returned: no owner identity,
 * no transcripts, no history, and no YouTube descriptions for third-party courses.
 */
export const publicCourseRoutes = new Hono<AppEnv>();

publicCourseRoutes.get('/courses/:slug', async c => {
  const normalized = normalizePublicCourseSlug(c.req.param('slug'));
  if ('error' in normalized) return c.json(toErrorBody('NOT_FOUND', 'Public course not found.'), 404, { 'Cache-Control': 'no-store' });
  const view = await getPublicCourseView(c.env, normalized.slug);
  if (!view) return c.json(toErrorBody('NOT_FOUND', 'Public course not found.'), 404, { 'Cache-Control': 'no-store' });
  const { course } = view;
  return c.json({
    slug: normalized.slug,
    name: course.name,
    description: course.description,
    tier: view.tier,
    indexable: view.indexable,
    updated_at: course.updated_at ?? course.created_at,
    videos: (course.videos ?? []).map(video => ({
      title: video.title,
      description: video.description,
      youtube_video_id: video.youtube_video_id ?? null,
    })),
  }, 200, { 'Cache-Control': 'public, max-age=60' });
});

publicCourseRoutes.get('/sitemap', async c => c.json({ courses: (await publicCourseSitemap(c.env)).map(entry => ({ slug: entry.slug, last_modified: entry.lastModified })) },
  200, { 'Cache-Control': 'public, max-age=300' }));
