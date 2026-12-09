import { readFileSync } from 'node:fs';
import { it } from 'vitest';
import { createPostgresYoutubeDescriptionRepository } from '../../src/persistence/postgres/youtube-description-repository';
import type { Bindings } from '../../src/types/bindings';
import { isolatedPostgres } from './isolated-postgres';
import { daysAgo, rows, youtubeDescriptionContract } from './youtube-description-contract';

const url = process.env.PERSISTENCE_TEST_DATABASE_URL;
(url ? it : it.skip)('PostgreSQL refreshes and expires only Data API sourced descriptions', async () => {
  const { pool, dispose } = await isolatedPostgres(url!);
  try {
    await pool.query(`CREATE TABLE videos(id bigint PRIMARY KEY,user_id text NOT NULL,source_type text NOT NULL,youtube_video_id text NOT NULL,description text NOT NULL)`);
    await pool.query(String(readFileSync(new URL('../../drizzle/0071_youtube_description_fetched_at.sql', import.meta.url), 'utf8')));
    for (const [id, source, youtubeId, description, age] of rows) {
      await pool.query(`INSERT INTO videos(id,user_id,source_type,youtube_video_id,description,youtube_description_fetched_at) VALUES ($1,'owner',$2,$3,$4,$5)`,
        [id, source, youtubeId, description, age === null ? null : daysAgo(age)]);
    }
    await youtubeDescriptionContract(createPostgresYoutubeDescriptionRepository({ DATABASE_POOL: pool } as Bindings), async () => {
      const result = await pool.query<{ id: string; description: string }>('SELECT id,description FROM videos ORDER BY id');
      return Object.fromEntries(result.rows.map(row => [row.id, row.description]));
    });
  } finally { await dispose(); }
});
