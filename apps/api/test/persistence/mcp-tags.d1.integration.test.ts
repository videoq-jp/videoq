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
