import { expect, it } from 'vitest';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import * as pgSchema from '../../src/db/schema';
import { createPostgresPublicCourseMetricsRepository } from '../../src/persistence/postgres/public-course-metrics';
import type { Bindings } from '../../src/types/bindings';
import { isolatedPostgres } from './isolated-postgres';

const url = process.env.PERSISTENCE_TEST_DATABASE_URL;

(url ? it : it.skip)('PostgreSQL totals the rollout numbers (#2181)', async () => {
  const { pool, dispose } = await isolatedPostgres(url!);
  try {
    const tables = {
      users: pgSchema.users, videoCourses: pgSchema.videoCourses, publicCourses: pgSchema.publicCourses, publicPublishers: pgSchema.publicPublishers,
      channelOptOuts: pgSchema.channelOptOuts, publicCourseReports: pgSchema.publicCourseReports, aiAnswerAttempts: pgSchema.aiAnswerAttempts,
      youtubeImportEvents: pgSchema.youtubeImportEvents,
    };
    await pool.query((await generateMigration(generateDrizzleJson({}), generateDrizzleJson(tables))).map(statement => statement.replaceAll('"public".', '')).join('\n'));
    await pool.query(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes) VALUES ('owner','owner','owner@example.test',false,0,0,0)`);
    await pool.query(`INSERT INTO video_courses(id,user_id,name,description,created_at,updated_at,display_order) VALUES (1,'owner','C','D',now(),now(),0),(2,'owner','C','D',now(),now(),1)`);
    await pool.query(`INSERT INTO public_courses(course_id,slug,status,tier,indexable) VALUES (1,'a-one','published','owner_verified',true),(2,'b-two','owner_unpublished','third_party',false)`);
    await pool.query(`INSERT INTO ai_answer_attempts(id,started_at,plan_code,quota_source,has_course,streamed,status) VALUES
      ('00000000-0000-4000-8000-00000000000a','2026-12-10T00:00:00Z','public','public',true,true,'completed'),('00000000-0000-4000-8000-00000000000c','2026-12-10T00:00:00Z','free','plan',true,true,'completed')`);
    await pool.query(`INSERT INTO youtube_import_events(user_id,youtube_video_id,allowance,created_at) VALUES ('owner','abcdefghij0','plan','2026-12-10T00:00:00Z')`);
    expect(await createPostgresPublicCourseMetricsRepository({ DATABASE_POOL: pool } as Bindings).metrics('2026-12-01T00:00:00.000Z')).toEqual({
      courses: { published: 1, ownerUnpublished: 1, suspended: 0, ownerVerified: 1, thirdParty: 0, indexable: 1 },
      publishers: 0, answers: { started: 1, completed: 1 }, imports: { plan: 1, public: 0 },
      reports: { unresolved: 0, received: 0 }, optOuts: { verified: 0, pending: 0 },
    });
  } finally { await dispose(); }
});
