import { describe, expect, it } from 'vitest';
import { publicAccessToken, publicSlugFromAccessToken } from '@videoq/domain/public-course';
import { chatThrottlePolicy, throttleConsumption } from '../src/domain/operations/throttle-policy';
import { stoppedFeatures } from '../src/lib/feature-kill-switch';
import { getCourseWithMembers, shareSlugExists } from '../src/repositories/chat-repository';
import type { Bindings } from '../src/types/bindings';
import { createD1Fixture } from './persistence/d1-fixture';

describe('public course access tokens (#2177)', () => {
  it('round-trips slugs and never matches share slugs', () => {
    expect(publicAccessToken('intro-ai')).toBe('public:intro-ai');
    expect(publicSlugFromAccessToken('public:Intro-AI')).toBe('intro-ai');
    expect(publicSlugFromAccessToken('intro-ai')).toBeNull();
    expect(publicSlugFromAccessToken('public:../x')).toBeNull();
    expect(publicSlugFromAccessToken(null)).toBeNull();
  });
});

describe('public course throttles', () => {
  it('limits anonymous viewers per address and signed-in viewers per account', () => {
    expect(chatThrottlePolicy(null, true, false, '203.0.113.1', true)).toEqual([
      { scope: 'chat_authenticated', ident: null }, { scope: 'chat_public_course_user', ident: null }, { scope: 'chat_public_course_ip', ident: '203.0.113.1' },
    ]);
    expect(chatThrottlePolicy('viewer', true, false, '203.0.113.1', true)).toEqual([
      { scope: 'chat_authenticated', ident: 'viewer' }, { scope: 'chat_public_course_user', ident: 'viewer' }, { scope: 'chat_public_course_ip', ident: null },
    ]);
    // Share links keep their existing policy.
    expect(chatThrottlePolicy(null, true, false, '203.0.113.1')).toContainEqual({ scope: 'chat_share_token_ip', ident: '203.0.113.1' });
  });

  it('lets a course override the daily cap but rejects invalid overrides', () => {
    expect(throttleConsumption({ scope: 'chat_public_course_daily', ident: '7' })).toMatchObject({ limit: 200, windowSec: 86400 });
    expect(throttleConsumption({ scope: 'chat_public_course_daily', ident: '7', limit: 50 })).toMatchObject({ limit: 50 });
    expect(throttleConsumption({ scope: 'chat_public_course_daily', ident: '7', limit: -1 })).toMatchObject({ limit: 200 });
  });

  it('accepts public_chat as a kill switch', () => {
    expect([...stoppedFeatures({ FEATURE_KILL_SWITCHES: 'public_chat' })]).toEqual(['public_chat']);
  });
});

describe('public course chat access on D1', () => {
  async function seeded(status: string) {
    const fixture = await createD1Fixture();
    const run = (sql: string) => fixture.database.prepare(sql).run();
    await run(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes) VALUES ('owner','owner','owner@example.test',0,0,0,0)`);
    await run(`INSERT INTO videos(id,file,title,description,uploaded_at,transcript,status,error_message,user_id,source_type,source_url,youtube_video_id)
      VALUES (10,'','Lesson','','2026-12-01T00:00:00.000Z','','completed','','owner','youtube','','abcdefghij0')`);
    await run(`INSERT INTO video_courses(id,user_id,name,description,created_at,updated_at,display_order,share_slug) VALUES (1,'owner','Course','Desc','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z',0,'shared-one')`);
    await run(`INSERT INTO video_course_members(course_id,video_id,added_at,"order") VALUES (1,10,'2026-12-01T00:00:00Z',0)`);
    await run(`INSERT INTO public_courses(course_id,slug,status) VALUES (1,'intro-ai','${status}')`);
    return fixture;
  }

  it('resolves a published course by its public token while the feature is on', async () => {
    const fixture = await seeded('published');
    try {
      const env = { DB: fixture.database, PERSISTENCE_BACKEND: 'd1', DEPLOYMENT_EDITION: 'cloud', PUBLIC_COURSES_STAGE: 'allowlist' } as unknown as Bindings;
      expect(await getCourseWithMembers(env, { courseId: 1, shareToken: 'public:intro-ai' })).toMatchObject({ id: 1, userId: 'owner', memberVideoIds: [10] });
      expect(await shareSlugExists(env, 'public:intro-ai')).toBe(true);
      // The token is bound to its course, and share slugs are unaffected.
      expect(await getCourseWithMembers(env, { courseId: 2, shareToken: 'public:intro-ai' })).toBeNull();
      expect(await shareSlugExists(env, 'shared-one')).toBe(true);
      expect(await shareSlugExists(env, 'public:shared-one')).toBe(false);
      // Switched off: public tokens stop resolving.
      const off = { ...env, PUBLIC_COURSES_STAGE: undefined } as Bindings;
      expect(await getCourseWithMembers(off, { courseId: 1, shareToken: 'public:intro-ai' })).toBeNull();
      expect(await shareSlugExists(off, 'public:intro-ai')).toBe(false);
    } finally { await fixture.dispose(); }
  }, 30_000);

  it('does not resolve unpublished or suspended courses', async () => {
    for (const status of ['owner_unpublished', 'suspended']) {
      const fixture = await seeded(status);
      try {
        const env = { DB: fixture.database, PERSISTENCE_BACKEND: 'd1', DEPLOYMENT_EDITION: 'cloud', PUBLIC_COURSES_STAGE: 'open' } as unknown as Bindings;
        expect(await getCourseWithMembers(env, { courseId: 1, shareToken: 'public:intro-ai' })).toBeNull();
      } finally { await fixture.dispose(); }
    }
  }, 30_000);
});
