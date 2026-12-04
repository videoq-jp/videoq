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
