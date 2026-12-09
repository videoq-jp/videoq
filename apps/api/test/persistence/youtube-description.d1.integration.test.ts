import { expect, it } from 'vitest';
import { createD1YoutubeDescriptionRepository } from '../../src/persistence/d1/youtube-description-repository';
import { createD1Fixture } from './d1-fixture';
import { backfillRows, categoryCounts, categoryQuery, categoryRows, daysAgo, rows, youtubeDescriptionBackfillContract, youtubeDescriptionContract, pendingRows, youtubeDescriptionPendingContract } from './youtube-description-contract';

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

type Row = readonly [number, string, string, string, string, boolean, string | null];
async function seeded(values: readonly Row[]) {
  const fixture = await createD1Fixture();
  await fixture.database.prepare(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes)
    VALUES ('owner','owner','owner@example.test',0,0,0,0)`).run();
  for (const [id, source, youtubeId, description, uploadedAt, managed, fetchedAt] of values) {
    await fixture.database.prepare(`INSERT INTO videos(id,file,title,description,uploaded_at,transcript,status,error_message,user_id,source_type,source_url,youtube_video_id,managed_by_lms,youtube_description_fetched_at)
      VALUES (?,'','Lesson',?,?,'','completed','','owner',?,'',?,?,?)`)
      .bind(id, description, uploadedAt, source, youtubeId, Number(managed), fetchedAt).run();
  }
  return fixture;
}

it('D1 backfills never-fetched descriptions only when opted in', async () => {
  const fixture = await seeded(backfillRows.map(([id, source, youtubeId, description]) => [id, source, youtubeId, description, '2026-11-01T00:00:00.000Z', false, null] as const));
  try {
    await youtubeDescriptionBackfillContract(createD1YoutubeDescriptionRepository(fixture.database), async () => {
      const { results } = await fixture.database.prepare('SELECT id,description FROM videos ORDER BY id').all<{ id: number; description: string }>();
      return Object.fromEntries(results.map(row => [row.id, row.description]));
    });
  } finally { await fixture.dispose(); }
}, 30_000);

it('D1 counts existing description categories with one read-only statement', async () => {
  const fixture = await seeded(categoryRows);
  try {
    const { results, meta } = await fixture.database.prepare(categoryQuery()).all<{ category: string; videos: number }>();
    expect(Object.fromEntries(results.map(row => [row.category, row.videos]))).toEqual(categoryCounts);
    expect(meta.changes).toBe(0);
  } finally { await fixture.dispose(); }
}, 30_000);

it('D1 retries the first fetch of system-owned descriptions without the backfill', async () => {
  const fixture = await seeded(pendingRows.map(([id, youtubeId, description]) => [id, 'youtube', youtubeId, description, '2026-11-01T00:00:00.000Z', false, null] as const));
  try {
    for (const [id, , , age] of pendingRows) {
      if (age !== null) await fixture.database.prepare('UPDATE videos SET youtube_description_pending_at=? WHERE id=?').bind(daysAgo(age), id).run();
    }
    await youtubeDescriptionPendingContract(createD1YoutubeDescriptionRepository(fixture.database), async () => {
      const { results } = await fixture.database.prepare('SELECT id,description FROM videos ORDER BY id').all<{ id: number; description: string }>();
      return Object.fromEntries(results.map(row => [row.id, row.description]));
    });
  } finally { await fixture.dispose(); }
}, 30_000);
