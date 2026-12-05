import { expect, it } from 'vitest';
import { createD1Fixture } from './d1-fixture';
import { callManagementTool } from '../../src/tools/management';
import type { Bindings } from '../../src/types/bindings';

it('MCP persists owned tags and memberships, rejects cross-owner changes, and reads back saved state', async () => {
  const fixture = await createD1Fixture();
  try {
    for (const user of ['owner', 'other']) {
      await fixture.database.prepare(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes)
        VALUES (?,?,?,0,0,0,0)`).bind(user, user, `${user}@example.test`).run();
    }
    const env = { DB: fixture.database, DEPLOYMENT_EDITION: 'cloud', USE_S3_STORAGE: 'false' } as Bindings;
    const owner = { env, userId: 'owner', canWrite: true };
    const other = { ...owner, userId: 'other' };
    const video = await fixture.database.prepare(`INSERT INTO videos(user_id,file,title,description,uploaded_at,transcript,status,error_message,source_type,source_url,youtube_video_id)
      VALUES ('owner','fixture.mp4','Fixture','',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'','completed','','uploaded','','') RETURNING id`).first<{ id: number }>();
    const created = await callManagementTool('create_tag', { name: 'Lecture', color: 'blue' }, owner) as { tag: { id: number } };
    const id = created.tag.id;
    await expect(callManagementTool('create_tag', { name: 'Lecture', color: 'blue' }, owner)).rejects.toMatchObject({ data: { status: 409 } });
    await callManagementTool('add_tags_to_video', { video_id: video!.id, tag_ids: [id, id] }, owner);
    await callManagementTool('add_tags_to_video', { video_id: video!.id, tag_ids: [id] }, owner);
    expect(await fixture.database.prepare('SELECT count(*) AS count FROM video_tags').first<number>('count')).toBe(1);
    await callManagementTool('update_tag', { tag_id: id, name: 'Renamed' }, owner);
    await expect(callManagementTool('get_video', { video_id: video!.id }, owner)).resolves.toMatchObject({ video: { tags: [expect.objectContaining({ id, name: 'Renamed' })] } });
    const foreign = await callManagementTool('create_tag', { name: 'Foreign' }, other) as { tag: { id: number } };
    for (const [name, args, actor] of [
      ['update_tag', { tag_id: id, name: 'Stolen' }, other],
      ['add_tags_to_video', { video_id: video!.id, tag_ids: [foreign.tag.id] }, owner],
      ['add_tags_to_video', { video_id: video!.id, tag_ids: [foreign.tag.id] }, other],
      ['remove_tag_from_video', { video_id: video!.id, tag_id: id }, other],
    ] as const) await expect(callManagementTool(name, args, actor)).rejects.toMatchObject({ data: { status: 404 } });
    await expect(callManagementTool('remove_tag_from_video', { video_id: video!.id, tag_id: id }, owner)).resolves.toMatchObject({ video: { tags: [] } });
    expect(await fixture.database.prepare('SELECT name FROM tags WHERE id=?').bind(id).first<string>('name')).toBe('Renamed');
    await expect(callManagementTool('list_tags', {}, owner)).resolves.toMatchObject({ tags: [expect.objectContaining({ id, name: 'Renamed', video_count: 0 })] });
  } finally { await fixture.dispose(); }
});

it('MCP global deletion removes empty tags and every attachment while preserving videos, courses and unrelated tags', async () => {
  const fixture = await createD1Fixture();
  try {
    for (const user of ['owner', 'other']) await fixture.database.prepare(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes) VALUES (?,?,?,0,0,0,0)`).bind(user, user, `${user}@example.test`).run();
    for (const id of [1, 2]) await fixture.database.prepare(`INSERT INTO videos(id,user_id,file,title,description,uploaded_at,transcript,status,error_message,source_type,source_url,youtube_video_id) VALUES (?,'owner','','Saved title','Saved description','2026-12-05','Saved transcript','completed','','uploaded','','')`).bind(id).run();
    await fixture.database.prepare(`INSERT INTO video_courses(id,user_id,name,description,created_at,updated_at,display_order) VALUES (1,'owner','Course','','2026-12-05','2026-12-05',0)`).run();
    await fixture.database.prepare(`INSERT INTO video_course_members(course_id,video_id,"order",added_at) VALUES (1,1,0,'2026-12-05'),(1,2,1,'2026-12-05')`).run();
    const env = { DB: fixture.database, DEPLOYMENT_EDITION: 'cloud', USE_S3_STORAGE: 'false' } as Bindings;
    const owner = { env, userId: 'owner', canWrite: true };
    const create = async (name: string, userId = 'owner') => (await callManagementTool('create_tag', { name }, { ...owner, userId }) as { tag: { id: number } }).tag.id;
    const empty = await create('Empty'), target = await create('Delete everywhere'), retained = await create('Retain'), foreign = await create('Foreign', 'other');
    for (const id of [1, 2]) await callManagementTool('add_tags_to_video', { video_id: id, tag_ids: [target, retained] }, owner);
    await expect(callManagementTool('delete_tag', { tag_id: foreign }, owner)).rejects.toMatchObject({ data: { status: 404 } });
    await expect(callManagementTool('delete_tag', { tag_id: target }, { ...owner, canWrite: false })).rejects.toMatchObject({ data: { status: 403 } });
    await expect(callManagementTool('delete_tag', { tag_id: empty }, owner)).resolves.toEqual({ success: true });
    await expect(callManagementTool('delete_tag', { tag_id: String(target) }, owner)).resolves.toEqual({ success: true });
    await expect(callManagementTool('delete_tag', { tag_id: target }, owner)).rejects.toMatchObject({ data: { status: 404 } });
    await expect(callManagementTool('list_tags', {}, owner)).resolves.toMatchObject({ meta: { total: 1 }, tags: [{ id: retained, video_count: 2 }] });
    for (const id of [1, 2]) await expect(callManagementTool('get_video', { video_id: id }, owner)).resolves.toMatchObject({ video: { id, title: 'Saved title', description: 'Saved description', tags: [{ id: retained }] } });
    expect((await fixture.database.prepare('SELECT transcript FROM videos ORDER BY id').all()).results).toEqual([{ transcript: 'Saved transcript' }, { transcript: 'Saved transcript' }]);
    expect(await fixture.database.prepare('SELECT count(*) AS n FROM video_course_members').first<number>('n')).toBe(2);
    expect(await fixture.database.prepare('SELECT count(*) AS n FROM tags WHERE id=?').bind(foreign).first<number>('n')).toBe(1);
  } finally { await fixture.dispose(); }
});
