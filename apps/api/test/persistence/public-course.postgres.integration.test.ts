import { it } from 'vitest';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import * as pgSchema from '../../src/db/schema';
import { createPostgresPublicCourseRepository } from '../../src/persistence/postgres/public-course-repository';
import type { Bindings } from '../../src/types/bindings';
import { isolatedPostgres } from './isolated-postgres';
import { publicCourseContract, seedPublicCourses } from './public-course-contract';

const url = process.env.PERSISTENCE_TEST_DATABASE_URL;

(url ? it : it.skip)('PostgreSQL stores public course state, metadata and the publisher allowlist', async () => {
  const { pool, dispose } = await isolatedPostgres(url!);
  try {
    const tables = {
      users: pgSchema.users, videos: pgSchema.videos, videoCourses: pgSchema.videoCourses, videoCourseMembers: pgSchema.videoCourseMembers,
      publicCourses: pgSchema.publicCourses, publicPublishers: pgSchema.publicPublishers, channelOptOuts: pgSchema.channelOptOuts,
      youtubeChannelVerifications: pgSchema.youtubeChannelVerifications,
    };
    const ddl = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(tables));
    await pool.query(ddl.map(statement => statement.replaceAll('"public".', '')).join('\n'));
    const execute = async (sql: string, args: unknown[] = []) => { let i = 0; await pool.query(sql.replaceAll('?', () => `$${++i}`), args); };
    for (const id of ['owner', 'other']) {
      await execute(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes)
        VALUES (?,?,?,false,0,0,0)`, [id, id, `${id}@example.test`]);
    }
    for (const [id, yt] of [[10, 'abcdefghij0'], [11, 'abcdefghij1']] as const) {
      await execute(`INSERT INTO videos(id,file,title,description,uploaded_at,transcript,status,error_message,user_id,source_type,source_url,youtube_video_id)
        VALUES (?,'','Lesson','',now(),'','completed','','owner','youtube','',?)`, [id, yt]);
    }
    await seedPublicCourses(execute);
    await publicCourseContract(createPostgresPublicCourseRepository({ DATABASE_POOL: pool } as Bindings));
  } finally { await dispose(); }
});
