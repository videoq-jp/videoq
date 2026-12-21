import { expect, it } from 'vitest';
import { createD1PublicCourseMetricsRepository } from '../../src/persistence/d1/public-course-metrics';
import { createD1Fixture } from './d1-fixture';

it('D1 totals the rollout numbers (#2181)', async () => {
  const fixture = await createD1Fixture();
  try {
    const run = (sql: string) => fixture.database.prepare(sql).run();
    await run(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes) VALUES ('owner','owner','owner@example.test',0,0,0,0)`);
    for (const id of [1, 2, 3]) await run(`INSERT INTO video_courses(id,user_id,name,description,created_at,updated_at,display_order) VALUES (${id},'owner','C','D','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z',${id})`);
    await run(`INSERT INTO public_courses(course_id,slug,status,tier,indexable) VALUES (1,'a-one','published','owner_verified',1),(2,'b-two','published','third_party',0),(3,'c-three','suspended','third_party',0)`);
    await run(`INSERT INTO public_publishers(user_id) VALUES ('owner')`);
    await run(`INSERT INTO ai_answer_attempts(id,started_at,plan_code,quota_source,has_course,streamed,status) VALUES
      ('a','2026-12-10T00:00:00.000Z','public','public',1,1,'completed'),('b','2026-12-10T00:00:00.000Z','public','public',1,1,'failed'),
      ('c','2026-12-10T00:00:00.000Z','free','plan',1,1,'completed'),('d','2026-10-01T00:00:00.000Z','public','public',1,1,'completed')`);
    await run(`INSERT INTO youtube_import_events(user_id,youtube_video_id,allowance,created_at) VALUES ('owner','abcdefghij0','plan','2026-12-10T00:00:00.000Z'),('owner','abcdefghij1','public','2026-12-10T00:00:00.000Z')`);
    await run(`INSERT INTO public_course_reports(course_id,slug,kind,details,reporter_email,status,created_at) VALUES (1,'a-one','other','x','r@example.test','open','2026-12-10T00:00:00.000Z')`);
    await run(`INSERT INTO channel_opt_outs(channel_id,verified) VALUES ('UC${'a'.repeat(22)}',1),('UC${'b'.repeat(22)}',0)`);
    expect(await createD1PublicCourseMetricsRepository(fixture.database).metrics('2026-12-01T00:00:00.000Z')).toEqual({
      courses: { published: 2, ownerUnpublished: 0, suspended: 1, ownerVerified: 1, thirdParty: 1, indexable: 1 },
      publishers: 1,
      answers: { started: 2, completed: 1 },
      imports: { plan: 1, public: 1 },
      reports: { unresolved: 1, received: 1 },
      optOuts: { verified: 1, pending: 1 },
    });
  } finally { await fixture.dispose(); }
}, 30_000);
