import { it } from 'vitest';
import { createD1PublicCourseModerationRepository } from '../../src/persistence/d1/public-course-moderation';
import { createD1PublicCourseRepository } from '../../src/persistence/d1/public-course-repository';
import { createD1Fixture } from './d1-fixture';
import { moderationContract } from './public-course-moderation-contract';

it('D1 handles public course notices and verified channel opt-outs', async () => {
  const fixture = await createD1Fixture();
  try {
    const run = (sql: string) => fixture.database.prepare(sql).run();
    await run(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes) VALUES ('owner','owner','owner@example.test',0,0,0,0)`);
    await run(`INSERT INTO videos(id,file,title,description,uploaded_at,transcript,status,error_message,user_id,source_type,source_url,youtube_video_id,youtube_channel_id)
      VALUES (10,'','Lesson','','2026-12-01T00:00:00.000Z','','completed','','owner','youtube','','abcdefghij0','UC${'a'.repeat(22)}')`);
    await run(`INSERT INTO video_courses(id,user_id,name,description,created_at,updated_at,display_order) VALUES (1,'owner','Course','Desc','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z',0)`);
    await run(`INSERT INTO video_course_members(course_id,video_id,added_at,"order") VALUES (1,10,'2026-12-01T00:00:00Z',0)`);
    await run(`INSERT INTO public_courses(course_id,slug,status) VALUES (1,'intro','published')`);
    await moderationContract(createD1PublicCourseModerationRepository(fixture.database), createD1PublicCourseRepository(fixture.database));
  } finally { await fixture.dispose(); }
}, 30_000);
