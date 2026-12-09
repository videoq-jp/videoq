import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createPostgresYoutubeDescriptionRepository } from '../../src/persistence/postgres/youtube-description-repository';
import type { Bindings } from '../../src/types/bindings';
import { isolatedPostgres } from './isolated-postgres';
import { backfillRows, categoryCounts, categoryQuery, categoryRows, daysAgo, rows, youtubeDescriptionBackfillContract, youtubeDescriptionContract, pendingRows, youtubeDescriptionPendingContract } from './youtube-description-contract';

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

type Row = readonly [number, string, string, string, string, boolean, string | null];
async function seeded(values: readonly Row[]) {
  const fixture = await isolatedPostgres(url!);
  await fixture.pool.query(`CREATE TABLE videos(id bigint PRIMARY KEY,user_id text NOT NULL,source_type text NOT NULL,youtube_video_id text NOT NULL,description text NOT NULL,
    uploaded_at timestamptz NOT NULL,managed_by_lms boolean NOT NULL)`);
  await fixture.pool.query(String(readFileSync(new URL('../../drizzle/0071_youtube_description_fetched_at.sql', import.meta.url), 'utf8')));
  for (const [id, source, youtubeId, description, uploadedAt, managed, fetchedAt] of values) {
    await fixture.pool.query(`INSERT INTO videos(id,user_id,source_type,youtube_video_id,description,uploaded_at,managed_by_lms,youtube_description_fetched_at)
      VALUES ($1,'owner',$2,$3,$4,$5,$6,$7)`, [id, source, youtubeId, description, uploadedAt, managed, fetchedAt]);
  }
  return fixture;
}

(url ? it : it.skip)('PostgreSQL backfills never-fetched descriptions only when opted in', async () => {
  const { pool, dispose } = await seeded(backfillRows.map(([id, source, youtubeId, description]) => [id, source, youtubeId, description, '2026-11-01T00:00:00.000Z', false, null] as const));
  try {
    await youtubeDescriptionBackfillContract(createPostgresYoutubeDescriptionRepository({ DATABASE_POOL: pool } as Bindings), async () => {
      const result = await pool.query<{ id: string; description: string }>('SELECT id,description FROM videos ORDER BY id');
      return Object.fromEntries(result.rows.map(row => [row.id, row.description]));
    });
  } finally { await dispose(); }
});

(url ? it : it.skip)('PostgreSQL counts existing description categories with one read-only statement', async () => {
  const { pool, dispose } = await seeded(categoryRows);
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN READ ONLY');
      const result = await client.query<{ category: string; videos: string }>(categoryQuery());
      expect(Object.fromEntries(result.rows.map(row => [row.category, Number(row.videos)]))).toEqual(categoryCounts);
    } finally { await client.query('ROLLBACK'); client.release(); }
  } finally { await dispose(); }
});

(url ? it : it.skip)('PostgreSQL retries the first fetch of system-owned descriptions without the backfill', async () => {
  const { pool, dispose } = await seeded(pendingRows.map(([id, youtubeId, description]) => [id, 'youtube', youtubeId, description, '2026-11-01T00:00:00.000Z', false, null] as const));
  try {
    for (const [id, , , age] of pendingRows) {
      if (age !== null) await pool.query('UPDATE videos SET youtube_description_pending_at=$1 WHERE id=$2', [daysAgo(age), id]);
    }
    await youtubeDescriptionPendingContract(createPostgresYoutubeDescriptionRepository({ DATABASE_POOL: pool } as Bindings), async () => {
      const result = await pool.query<{ id: string; description: string }>('SELECT id,description FROM videos ORDER BY id');
      return Object.fromEntries(result.rows.map(row => [row.id, row.description]));
    });
  } finally { await dispose(); }
});
