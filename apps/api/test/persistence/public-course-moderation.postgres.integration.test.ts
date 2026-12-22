import { it } from 'vitest';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import * as pgSchema from '../../src/db/schema';
import { createPostgresPublicCourseModerationRepository } from '../../src/persistence/postgres/public-course-moderation';
import { createPostgresPublicCourseRepository } from '../../src/persistence/postgres/public-course-repository';
import type { Bindings } from '../../src/types/bindings';
import { isolatedPostgres } from './isolated-postgres';
import { moderationContract } from './public-course-moderation-contract';

const url = process.env.PERSISTENCE_TEST_DATABASE_URL;

(url ? it : it.skip)('PostgreSQL handles public course notices and verified channel opt-outs', async () => {
  const { pool, dispose } = await isolatedPostgres(url!);
  try {
    const tables = {
      users: pgSchema.users, videos: pgSchema.videos, videoCourses: pgSchema.videoCourses, videoCourseMembers: pgSchema.videoCourseMembers,
      publicCourses: pgSchema.publicCourses, publicPublishers: pgSchema.publicPublishers, channelOptOuts: pgSchema.channelOptOuts,
      publicCourseReports: pgSchema.publicCourseReports, youtubeChannelVerifications: pgSchema.youtubeChannelVerifications,
    };
    await pool.query((await generateMigration(generateDrizzleJson({}), generateDrizzleJson(tables))).map(statement => statement.replaceAll('"public".', '')).join('\n'));
    await pool.query(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes) VALUES ('owner','owner','owner@example.test',false,0,0,0)`);
    await pool.query(`INSERT INTO videos(id,file,title,description,uploaded_at,transcript,status,error_message,user_id,source_type,source_url,youtube_video_id,youtube_channel_id)
      VALUES (10,'','Lesson','',now(),'','completed','','owner','youtube','','abcdefghij0','UC${'a'.repeat(22)}')`);
    await pool.query(`INSERT INTO video_courses(id,user_id,name,description,created_at,updated_at,display_order) VALUES (1,'owner','Course','Desc',now(),now(),0)`);
    await pool.query(`INSERT INTO video_course_members(course_id,video_id,added_at,"order") VALUES (1,10,now(),0)`);
    await pool.query(`INSERT INTO public_courses(course_id,slug,status) VALUES (1,'intro','published')`);
    const env = { DATABASE_POOL: pool } as Bindings;
    await moderationContract(createPostgresPublicCourseModerationRepository(env), createPostgresPublicCourseRepository(env));
  } finally { await dispose(); }
});
