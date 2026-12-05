import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createD1Fixture } from './d1-fixture';
import { isolatedPostgres } from './isolated-postgres';
import { createD1YoutubeDescriptionRepository } from '../../src/persistence/d1/youtube-description-repository';
import { createPostgresYoutubeDescriptionRepository } from '../../src/persistence/postgres/youtube-description-repository';
import { descriptionAppendix, MAX_DESCRIPTION_CHARACTERS } from '../../src/domain/media/youtube-description';
import type { YoutubeDescriptionRepository } from '../../src/persistence/contracts/youtube-description-repository';
import type { Bindings } from '../../src/types/bindings';
const url = process.env.PERSISTENCE_TEST_DATABASE_URL;
for (const backend of ['d1', 'postgres'] as const) {
  describe.skipIf(backend === 'postgres' && !url)(`${backend} YouTube description import`, () => {
    let repo: YoutubeDescriptionRepository, dispose: () => Promise<void>;
    let execute: (query: string, params?: unknown[]) => Promise<void>;
    let read: (id?: number) => Promise<string>;
    beforeAll(async () => {
      if (backend === 'd1') {
        const f = await createD1Fixture(); dispose = f.dispose;
        repo = createD1YoutubeDescriptionRepository(f.database);
        execute = async (query, params = []) => { await f.database.prepare(query).bind(...params).run(); };
        read = async (id = 1) => (await f.database.prepare('SELECT description FROM videos WHERE id=?').bind(id).first<string>('description'))!;
        await execute("INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes) VALUES('owner','owner','owner@example.test',0,0,0,0),('foreign','foreign','foreign@example.test',0,0,0,0)");
        for (const [id, owner, source] of [[1, 'owner', 'youtube'], [2, 'foreign', 'youtube'], [3, 'owner', 'uploaded']]) {
          await execute("INSERT INTO videos(id,user_id,file,title,description,uploaded_at,transcript,status,error_message,source_type,source_url,youtube_video_id) VALUES(?,?,'','Title','Manual note','2026-12-05','','pending','',?,'','abcdefghijk')", [id, owner, source]);
        }
      } else {
        const f = await isolatedPostgres(url!); dispose = f.dispose;
        await f.pool.query("CREATE TABLE users(id text PRIMARY KEY,searchapi_api_key_encrypted text); CREATE TABLE videos(id bigint PRIMARY KEY,user_id text NOT NULL,description text NOT NULL,source_type text NOT NULL,youtube_video_id text NOT NULL); INSERT INTO users VALUES('owner','owner-envelope'),('foreign','foreign-envelope'); INSERT INTO videos VALUES(1,'owner','Manual note','youtube','abcdefghijk'),(2,'foreign','Manual note','youtube','abcdefghijk'),(3,'owner','Manual note','uploaded','abcdefghijk')");
        repo = createPostgresYoutubeDescriptionRepository({ DATABASE_POOL: f.pool } as Bindings);
        execute = async (query, params = []) => { let n = 0; await f.pool.query(query.replaceAll('?', () => `$${++n}`), params); };
        read = async (id = 1) => (await f.pool.query<{ description: string }>('SELECT description FROM videos WHERE id=$1', [id])).rows[0].description;
      }
    });
    beforeEach(async () => { await execute("UPDATE videos SET description='Manual note'"); });
    afterAll(async () => { await dispose?.(); });
    it('restricts source credentials and mutations to the video owner and YouTube source', async () => {
      expect(await repo.source(1, 'foreign')).toBeNull();
      expect(await repo.source(2, 'owner')).toBeNull();
      expect(await repo.source(3, 'owner')).toBeNull();
      expect(await repo.source(1, 'owner')).toMatchObject({ youtubeVideoId: 'abcdefghijk' });
      expect(await repo.append(1, 'foreign', 'abcdefghijk', 'Imported')).toBe('missing');
      expect(await repo.append(1, 'owner', 'other-video', 'Imported')).toBe('missing');
      expect(await read()).toBe('Manual note');
    });
    it('preserves the latest manual edit instead of writing back a stale snapshot', async () => {
      await repo.source(1, 'owner');
      await execute('UPDATE videos SET description=? WHERE id=1', ['Edited while provider request was pending']);
      const imported = '日本語 😀\n00:00 Intro\nhttps://example.test?q=1&b=2\n<script>alert(1)</script>';
      expect(await repo.append(1, 'owner', 'abcdefghijk', imported)).toBe('appended');
      expect(await read()).toBe('Edited while provider request was pending' + descriptionAppendix('abcdefghijk', imported));
    });
    it('serializes duplicate delivery without appending duplicate blocks', async () => {
      const results = await Promise.all(Array.from({ length: 8 }, () => repo.append(1, 'owner', 'abcdefghijk', 'Imported')));
      expect(results.filter(value => value === 'appended')).toHaveLength(1);
      expect(await read()).toBe('Manual note' + descriptionAppendix('abcdefghijk', 'Imported'));
    });
    it('stores the original metadata directly when empty and preserves it on empty or duplicate imports', async () => {
      await execute("UPDATE videos SET description='' WHERE id=1");
      expect(await repo.append(1, 'owner', 'abcdefghijk', 'Original\nBody')).toBe('appended');
      expect(await repo.append(1, 'owner', 'abcdefghijk', '')).toBe('unchanged');
      expect(await repo.append(1, 'owner', 'abcdefghijk', 'Original\nBody')).toBe('unchanged');
      expect(await read()).toBe('Original\nBody');
    });
    it('reports combined size limits without truncating either source and counts Unicode code points', async () => {
      const text = '😀'.repeat(MAX_DESCRIPTION_CHARACTERS);
      expect(await repo.append(1, 'owner', 'abcdefghijk', text)).toBe('too_long');
      expect(await read()).toBe('Manual note');
      await execute("UPDATE videos SET description='' WHERE id=1");
      expect(await repo.append(1, 'owner', 'abcdefghijk', text)).toBe('appended');
      expect(await read()).toBe(text);
    });
  });
}
