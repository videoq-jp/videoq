import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { isolatedPostgres } from './isolated-postgres';
import { createPostgresVideoMutationRepository } from '../../src/persistence/postgres/video-mutation-repository';
import type { Bindings } from '../../src/types/bindings';

const url = process.env.PERSISTENCE_TEST_DATABASE_URL;
(url ? it : it.skip)('PostgreSQL retries atomically under concurrency and rolls back on outbox failure', async () => {
  const { pool, dispose } = await isolatedPostgres(url!);
  try {
    await pool.query(`CREATE TABLE videos(id bigserial PRIMARY KEY,user_id text NOT NULL,status text NOT NULL,error_message text NOT NULL,source_type text NOT NULL);
      CREATE TABLE external_tasks(id bigserial PRIMARY KEY,kind text NOT NULL,payload jsonb NOT NULL,dedupe_key text NOT NULL UNIQUE,
        attempts integer NOT NULL DEFAULT 0,available_at timestamptz NOT NULL DEFAULT now(),locked_at timestamptz,completed_at timestamptz,dead_at timestamptz,
        effect_applied_at timestamptz,last_error text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
      INSERT INTO videos(user_id,status,error_message,source_type) VALUES ('owner','error','YOUTUBE_AUTH_FAILED','youtube');`);
    await pool.query(readFileSync(new URL('../../drizzle/0069_colossal_lifeguard.sql', import.meta.url), 'utf8').replaceAll('"public"."videos"', '"videos"'));
    await pool.query(String(readFileSync(new URL('../../drizzle/0070_steady_amazoness.sql', import.meta.url), 'utf8')));
    let now = Date.parse('2026-12-05T00:00:00Z');
    const repo = createPostgresVideoMutationRepository({ DATABASE_POOL: pool } as Bindings, () => now);
    expect(await repo.retryYoutube(1, 'other')).toEqual({ accepted: false, taskId: null });
    const results = await Promise.all([repo.retryYoutube(1, 'owner'), repo.retryYoutube(1, 'owner')]);
    expect(results.filter(r => r.accepted)).toHaveLength(1);
    expect((await pool.query('SELECT status,error_message FROM videos')).rows).toEqual([{ status: 'pending', error_message: '' }]);
    expect((await pool.query('SELECT payload FROM external_tasks')).rows).toEqual([
      { payload: { message: expect.objectContaining({ type: 'transcribe_video', payload: expect.objectContaining({ video_id: 1, retry_generation: expect.any(String) }) }) } },
    ]);
    now += 60_000;
    await pool.query(`UPDATE videos SET status='error',error_message='YOUTUBE_AUTH_FAILED';
      CREATE FUNCTION reject_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test outbox failure'; END $$;
      CREATE TRIGGER reject_outbox BEFORE INSERT ON external_tasks FOR EACH ROW EXECUTE FUNCTION reject_outbox()`);
    await expect(repo.retryYoutube(1, 'owner')).rejects.toThrow();
    expect((await pool.query('SELECT status,error_message FROM videos')).rows).toEqual([{ status: 'error', error_message: 'YOUTUBE_AUTH_FAILED' }]);
  } finally { await dispose(); }
});
