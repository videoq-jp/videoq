import { expect, it } from 'vitest';
import { createD1Fixture } from './d1-fixture';
import { createD1VideoMutationRepository } from '../../src/persistence/d1/video-mutation-repository';

it('retries only owned failed YouTube videos, preserves data and quota, and atomically queues once under concurrent requests', async () => {
  const fixture = await createD1Fixture();
  try {
    await fixture.database.prepare(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes)
      VALUES ('owner','owner','owner@example.test',0,0,17,0)`).run();
    const create = async (source: string, status: string) => (await fixture.database.prepare(`INSERT INTO videos(user_id,file,title,description,uploaded_at,transcript,status,error_message,source_type,source_url,youtube_video_id)
      VALUES ('owner','','Title','Description',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'saved transcript',?,'YOUTUBE_AUTH_FAILED',?,'https://youtu.be/abcdefghijk','abcdefghijk') RETURNING id`).bind(status, source).first<{ id: number }>())!.id;
    const id = await create('youtube', 'error');
    const repo = createD1VideoMutationRepository(fixture.database);
    expect(await repo.retryYoutube(id, 'other')).toEqual({ accepted: false, taskId: null });
    expect(await repo.retryYoutube(id + 1000, 'owner')).toEqual({ accepted: false, taskId: null });
    for (const [source, status] of [['uploaded', 'error'], ['youtube', 'completed'], ['youtube', 'processing'], ['youtube', 'pending']]) {
      expect(await repo.retryYoutube(await create(source, status), 'owner')).toEqual({ accepted: false, taskId: null });
    }
    const results = await Promise.all([repo.retryYoutube(id, 'owner'), repo.retryYoutube(id, 'owner')]);
    expect(results.filter(r => r.accepted)).toHaveLength(1);
    expect(await fixture.database.prepare('SELECT status,error_message,title,transcript FROM videos WHERE id=?').bind(id).first()).toMatchObject({ status: 'pending', error_message: '', title: 'Title', transcript: 'saved transcript' });
    const tasks = await fixture.database.prepare('SELECT payload FROM external_tasks').all<{ payload: string }>();
    expect(tasks.results).toHaveLength(1);
    expect(JSON.parse(tasks.results[0].payload).message).toMatchObject({ type: 'transcribe_video', payload: { video_id: id } });
    expect(await fixture.database.prepare('SELECT used_processing_seconds FROM users').first<number>('used_processing_seconds')).toBe(17);
    expect(await fixture.database.prepare('SELECT count(*) AS n FROM mutation_receipts').first<number>('n')).toBe(0);
  } finally { await fixture.dispose(); }
});

it('rolls back the pending transition when durable outbox insertion fails', async () => {
  const fixture = await createD1Fixture();
  try {
    await fixture.database.prepare(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes)
      VALUES ('owner','owner','owner@example.test',0,0,0,0)`).run();
    const row = await fixture.database.prepare(`INSERT INTO videos(user_id,file,title,description,uploaded_at,transcript,status,error_message,source_type,source_url,youtube_video_id)
      VALUES ('owner','','Title','',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'','error','YOUTUBE_AUTH_FAILED','youtube','','abcdefghijk') RETURNING id`).first<{ id: number }>();
    await fixture.database.prepare(`CREATE TRIGGER reject_retry_outbox BEFORE INSERT ON external_tasks BEGIN SELECT RAISE(ABORT, 'test outbox failure'); END`).run();
    await expect(createD1VideoMutationRepository(fixture.database).retryYoutube(row!.id, 'owner')).rejects.toThrow();
    expect(await fixture.database.prepare('SELECT status,error_message FROM videos WHERE id=?').bind(row!.id).first()).toEqual({ status: 'error', error_message: 'YOUTUBE_AUTH_FAILED' });
    expect(await fixture.database.prepare('SELECT count(*) AS n FROM mutation_receipts').first<number>('n')).toBe(0);
  } finally { await fixture.dispose(); }
});

it('persists a generation per admission, enforces cooldown/daily limits, and resets only after the rolling window', async () => {
  const fixture = await createD1Fixture();
  try {
    await fixture.database.prepare(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes) VALUES ('owner','owner','owner@example.test',0,0,0,0)`).run();
    await fixture.database.prepare(`INSERT INTO videos(id,user_id,file,title,description,uploaded_at,transcript,status,error_message,source_type,source_url,youtube_video_id) VALUES (1,'owner','','Title','','2026-12-05','saved','error','YOUTUBE_AUTH_FAILED','youtube','','abcdefghijk')`).run();
    const start = Date.parse('2026-12-05T00:00:00Z');
    let now = start;
    const repo = createD1VideoMutationRepository(fixture.database, undefined, undefined, () => now);
    const generations: string[] = [];
    for (let count = 1; count <= 5; count++) {
      expect((await repo.retryYoutube(1, 'owner')).accepted).toBe(true);
      const state = await fixture.database.prepare('SELECT generation,manual_attempts,automatic_attempts,automatic_retry_pending FROM video_youtube_recovery WHERE video_id=1').first<{ generation: string; manual_attempts: number }>();
      expect(state).toMatchObject({ manual_attempts: count, automatic_attempts: 0, automatic_retry_pending: 0 });
      generations.push(state!.generation);
      expect(await fixture.database.prepare('SELECT revision FROM video_index_versions WHERE video_id=1').first<string>('revision')).toBe(state!.generation);
      await fixture.database.prepare("UPDATE videos SET status='error' WHERE id=1").run();
      expect(await repo.retryYoutube(1, 'owner')).toEqual({ accepted: false, taskId: null, retryAfterSeconds: count === 5 ? 86_160 : 60 });
      now += 60_000;
    }
    expect(new Set(generations).size).toBe(5);
    expect(await repo.retryYoutube(1, 'owner')).toEqual({ accepted: false, taskId: null, retryAfterSeconds: 86_100 });
    expect(await fixture.database.prepare('SELECT count(*) AS n FROM external_tasks').first<number>('n')).toBe(5);
    now = start + 86_400_000;
    expect((await repo.retryYoutube(1, 'owner')).accepted).toBe(true);
    expect(await fixture.database.prepare('SELECT manual_attempts FROM video_youtube_recovery WHERE video_id=1').first<number>('manual_attempts')).toBe(5);
    const payloads = await fixture.database.prepare('SELECT payload FROM external_tasks').all<{ payload: string }>();
    expect(payloads.results.every(p => typeof JSON.parse(p.payload).message.payload.retry_generation === 'string')).toBe(true);
  } finally { await fixture.dispose(); }
});
