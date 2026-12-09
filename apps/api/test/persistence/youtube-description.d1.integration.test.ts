import { it } from 'vitest';
import { createD1YoutubeDescriptionRepository } from '../../src/persistence/d1/youtube-description-repository';
import { createD1Fixture } from './d1-fixture';
import { daysAgo, rows, youtubeDescriptionContract } from './youtube-description-contract';

it('D1 refreshes and expires only Data API sourced descriptions', async () => {
  const fixture = await createD1Fixture();
  try {
    await fixture.database.prepare(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes)
      VALUES ('owner','owner','owner@example.test',0,0,0,0)`).run();
    for (const [id, source, youtubeId, description, age] of rows) {
      await fixture.database.prepare(`INSERT INTO videos(id,file,title,description,uploaded_at,transcript,status,error_message,user_id,source_type,source_url,youtube_video_id,youtube_description_fetched_at)
        VALUES (?,'','Lesson',?,'2026-11-01T00:00:00.000Z','','completed','','owner',?,'',?,?)`)
        .bind(id, description, source, youtubeId, age === null ? null : daysAgo(age)).run();
    }
    await youtubeDescriptionContract(createD1YoutubeDescriptionRepository(fixture.database), async () => {
      const { results } = await fixture.database.prepare('SELECT id,description FROM videos ORDER BY id').all<{ id: number; description: string }>();
      return Object.fromEntries(results.map(row => [row.id, row.description]));
    });
  } finally { await fixture.dispose(); }
}, 30_000);
