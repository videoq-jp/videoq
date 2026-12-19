import { it } from 'vitest';
import { createD1PublicCourseRepository } from '../../src/persistence/d1/public-course-repository';
import { createD1Fixture } from './d1-fixture';
import { publicCourseContract, seedPublicCourses } from './public-course-contract';

it('D1 stores public course state, metadata and the publisher allowlist', async () => {
  const fixture = await createD1Fixture();
  try {
    const execute = async (sql: string, args: unknown[] = []) => { await fixture.database.prepare(sql).bind(...args).run(); };
    for (const id of ['owner', 'other']) {
      await execute(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes) VALUES (?,?,?,0,0,0,0)`, [id, id, `${id}@example.test`]);
    }
    for (const [id, yt] of [[10, 'abcdefghij0'], [11, 'abcdefghij1']] as const) {
      await execute(`INSERT INTO videos(id,file,title,description,uploaded_at,transcript,status,error_message,user_id,source_type,source_url,youtube_video_id)
        VALUES (?,'','Lesson','','2026-12-01T00:00:00.000Z','','completed','','owner','youtube','',?)`, [id, yt]);
    }
    await seedPublicCourses(execute);
    await publicCourseContract(createD1PublicCourseRepository(fixture.database));
  } finally { await fixture.dispose(); }
}, 30_000);
