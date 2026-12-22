import { expect, it } from 'vitest';
import { isolatedPostgres } from './isolated-postgres';
import { callManagementTool } from '../../src/tools/management';
import type { Bindings } from '../../src/types/bindings';

const url = process.env.PERSISTENCE_TEST_DATABASE_URL;
(url ? it : it.skip)('MCP PostgreSQL deletion preserves videos, course membership, and other owners/tags', async () => {
  const { pool, dispose } = await isolatedPostgres(url!);
  try {
    await pool.query(`CREATE TABLE tags(id bigserial PRIMARY KEY,name text NOT NULL,color text NOT NULL,created_at timestamptz NOT NULL,user_id text NOT NULL,UNIQUE(name,user_id));
      CREATE TABLE videos(id bigserial PRIMARY KEY,title text NOT NULL,transcript text NOT NULL);
      CREATE TABLE video_tags(id bigserial PRIMARY KEY,tag_id bigint REFERENCES tags(id) ON DELETE CASCADE,video_id bigint REFERENCES videos(id),added_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE video_course_members(course_id bigint NOT NULL,video_id bigint REFERENCES videos(id));
      INSERT INTO videos(title,transcript) VALUES ('First','First transcript'),('Second','Second transcript');
      INSERT INTO video_course_members VALUES (1,1),(1,2);`);
    const env = { DATABASE_POOL: pool, USE_S3_STORAGE: 'false' } as Bindings;
    const owner = { env, userId: 'owner', canWrite: true };
    const create = async (name: string, userId = 'owner') => (await callManagementTool('create_tag', { name }, { ...owner, userId }) as { tag: { id: number } }).tag.id;
    const target = await create('Delete everywhere'), retained = await create('Retained'), empty = await create('Empty'), foreign = await create('Foreign', 'other');
    await pool.query('INSERT INTO video_tags(tag_id,video_id) VALUES ($1,1),($1,2),($2,1),($2,2)', [target, retained]);
    const before = (await pool.query('SELECT * FROM videos ORDER BY id')).rows;
    await expect(callManagementTool('delete_tag', { tag_id: foreign }, owner)).rejects.toMatchObject({ data: { status: 404 } });
    await expect(callManagementTool('delete_tag', { tag_id: target }, { ...owner, canWrite: false })).rejects.toMatchObject({ data: { status: 403 } });
    await expect(callManagementTool('delete_tag', { tag_id: empty }, owner)).resolves.toEqual({ success: true });
    await expect(callManagementTool('delete_tag', { tag_id: String(target) }, owner)).resolves.toEqual({ success: true });
    await expect(callManagementTool('delete_tag', { tag_id: target }, owner)).rejects.toMatchObject({ data: { status: 404 } });
    await expect(callManagementTool('list_tags', {}, owner)).resolves.toMatchObject({ meta: { total: 1 }, tags: [{ id: retained, video_count: 2 }] });
    expect((await pool.query('SELECT * FROM videos ORDER BY id')).rows).toEqual(before);
    expect((await pool.query('SELECT count(*)::int AS n FROM video_course_members')).rows[0].n).toBe(2);
    expect((await pool.query('SELECT tag_id::int,video_id::int FROM video_tags ORDER BY video_id')).rows).toEqual([{ tag_id: retained, video_id: 1 }, { tag_id: retained, video_id: 2 }]);
    expect((await pool.query('SELECT count(*)::int AS n FROM tags WHERE id=$1', [foreign])).rows[0].n).toBe(1);
  } finally { await dispose(); }
});
