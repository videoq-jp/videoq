import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { publicCourseRoutes } from '../src/features/public-courses/routes';
import { getPublicCourseView } from '../src/integrations/public-course-view';
import type { AppEnv, Bindings } from '../src/types/bindings';
import { createD1Fixture } from './persistence/d1-fixture';

const app = new Hono<AppEnv>().route('/api/public', publicCourseRoutes);

async function seeded(tier: string, status = 'published', indexable = 1) {
  const fixture = await createD1Fixture();
  const run = (sql: string) => fixture.database.prepare(sql).run();
  await run(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes) VALUES ('owner','owner','owner@example.test',0,0,0,0)`);
  await run(`INSERT INTO videos(id,file,title,description,uploaded_at,transcript,status,error_message,user_id,source_type,source_url,youtube_video_id)
    VALUES (10,'','Lesson','Someone else''s YouTube description','2026-12-01T00:00:00.000Z','secret transcript','completed','','owner','youtube','','abcdefghij0')`);
  await run(`INSERT INTO video_courses(id,user_id,name,description,created_at,updated_at,display_order) VALUES (1,'owner','Course','Owner text','2026-12-01T00:00:00Z','2026-12-02T00:00:00Z',0)`);
  await run(`INSERT INTO video_course_members(course_id,video_id,added_at,"order") VALUES (1,10,'2026-12-01T00:00:00Z',0)`);
  await run(`INSERT INTO public_courses(course_id,slug,status,tier,indexable) VALUES (1,'intro-ai','${status}','${tier}',${indexable})`);
  const env = { DB: fixture.database, PERSISTENCE_BACKEND: 'd1', DEPLOYMENT_EDITION: 'cloud', PUBLIC_COURSES_STAGE: 'allowlist', PUBLIC_COURSES_INDEXING: 'on' } as unknown as Bindings;
  return { fixture, env };
}

describe('public course page data (#2178)', () => {
  it('removes third-party YouTube descriptions and never returns transcripts or the owner', async () => {
    const { fixture, env } = await seeded('third_party');
    try {
      const response = await app.request('/api/public/courses/Intro-AI', {}, env);
      expect(response.status).toBe(200);
      const body = await response.json<Record<string, unknown>>();
      expect(body).toEqual({
        slug: 'intro-ai', name: 'Course', description: 'Owner text', tier: 'third_party', indexable: true,
        updated_at: expect.any(String), videos: [{ title: 'Lesson', description: '', youtube_video_id: 'abcdefghij0' }],
      });
      expect(JSON.stringify(body)).not.toMatch(/secret transcript|owner@example|Someone else/);
      const view = await getPublicCourseView(env, 'intro-ai');
      expect(view?.course).toMatchObject({ access_role: 'public', share_slug: null });
      expect(view?.course.videos?.[0]?.description).toBe('');
    } finally { await fixture.dispose(); }
  }, 30_000);

  it('keeps descriptions for owner-verified courses', async () => {
    const { fixture, env } = await seeded('owner_verified');
    try {
      const body = await (await app.request('/api/public/courses/intro-ai', {}, env)).json<{ videos: { description: string }[] }>();
      expect(body.videos[0].description).toBe("Someone else's YouTube description");
    } finally { await fixture.dispose(); }
  }, 30_000);

  it('answers 404 for unpublished courses, unknown slugs and while the feature is off', async () => {
    const { fixture, env } = await seeded('third_party', 'owner_unpublished');
    try {
      expect((await app.request('/api/public/courses/intro-ai', {}, env)).status).toBe(404);
      expect((await app.request('/api/public/courses/no', {}, env)).status).toBe(404);
    } finally { await fixture.dispose(); }
    const published = await seeded('third_party');
    try {
      expect((await app.request('/api/public/courses/intro-ai', {}, { ...published.env, PUBLIC_COURSES_STAGE: undefined })).status).toBe(404);
    } finally { await published.fixture.dispose(); }
  }, 30_000);

  it('lists only indexable courses, and nothing while indexing is off', async () => {
    const { fixture, env } = await seeded('third_party');
    try {
      expect(await (await app.request('/api/public/sitemap', {}, env)).json()).toEqual({ courses: [{ slug: 'intro-ai', last_modified: expect.any(String) }] });
      expect(await (await app.request('/api/public/sitemap', {}, { ...env, PUBLIC_COURSES_INDEXING: undefined })).json()).toEqual({ courses: [] });
    } finally { await fixture.dispose(); }
    const hidden = await seeded('third_party', 'published', 0);
    try {
      expect(await (await app.request('/api/public/sitemap', {}, hidden.env)).json()).toEqual({ courses: [] });
    } finally { await hidden.fixture.dispose(); }
  }, 30_000);
});
