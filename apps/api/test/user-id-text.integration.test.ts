import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import { users, session, oauthClient, oauthAccessToken, oauthRefreshToken, oauthConsent, externalTasks, videoCourses, videoCourseMemberships, videoCourseInvitations } from '../src/db/schema';
import { createApp } from '../src/app';
import { testAuthHeaders } from './helpers/auth';
import { createD1Fixture } from './persistence/d1-fixture';
import { isolatedPostgres } from './persistence/isolated-postgres';
import type { Bindings } from '../src/types/bindings';

for (const backend of ['d1', 'postgres'] as const) {
  describe.skipIf(backend === 'postgres' && !process.env.PERSISTENCE_TEST_DATABASE_URL)(`${backend} user identifier text contract`, () => {
    let env: Bindings;
    let dispose: () => Promise<void>;
    beforeAll(async () => {
      let execute: (sql: string, args?: unknown[]) => Promise<void>;
      if (backend === 'd1') {
        const f = await createD1Fixture();
        dispose = f.dispose;
        env = { DB: f.database, DEPLOYMENT_EDITION: 'cloud', RUNTIME: 'node' } as Bindings;
        execute = async (sql, args = []) => { await f.database.prepare(sql).bind(...args).run(); };
      } else {
        const f = await isolatedPostgres(process.env.PERSISTENCE_TEST_DATABASE_URL!);
        dispose = f.dispose;
        env = { DATABASE_POOL: f.pool, DEPLOYMENT_EDITION: 'onprem' } as Bindings;
        const schema = { users, session, oauthClient, oauthAccessToken, oauthRefreshToken, oauthConsent, externalTasks, videoCourses, videoCourseMemberships, videoCourseInvitations };
        await f.pool.query((await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema))).map(s => s.replaceAll('"public".', '')).join('\n'));
        execute = async (sql, args = []) => { let i = 0; await f.pool.query(sql.replaceAll('?', () => `$${++i}`), args); };
      }
      Object.assign(env, { ENVIRONMENT: 'development', BETTER_AUTH_URL: 'https://audit.example', BETTER_AUTH_SECRET: 'synthetic-audit-secret-01234567890123456789' });
      await execute("INSERT INTO users(id,username,email,role,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes) VALUES('actor','Audit','audit@example.test','admin',false,0,0,0)");
      await execute("INSERT INTO video_courses(id,name,description,created_at,updated_at,user_id,display_order) VALUES(1,'Audit course','','2026-01-01','2026-01-01','actor',0)");
    });
    afterAll(async () => { await dispose?.(); });
    const app = createApp();
    it.each(['admin.resetAccess', 'admin.patchQuota', 'admin.patchUsage', 'admin.patchFlags', 'admin.deleteUser'] as const)(
      'rejects NUL at the %s mutation boundary', async operation => {
        const response = await app.request('/api/trpc/' + operation, {
          method: 'POST', headers: { ...testAuthHeaders('actor'), 'content-type': 'application/json' },
          body: JSON.stringify({ id: 'bad\u0000user' }),
        }, env);
        expect(response.status).toBe(400);
        expect(await response.text()).toContain('NUL');
      });
    for (const identifier of ['missing-user', 'bad\u0000user']) {
      it(`admin.getUser ${JSON.stringify(identifier)} returns a controlled missing-user response`, async () => {
        const input = encodeURIComponent(JSON.stringify({ id: identifier }));
        const response = await app.request('/api/trpc/admin.getUser?input=' + input, { headers: testAuthHeaders('actor') }, env);
        const body = await response.text();
        expect(body).not.toContain('INTERNAL_SERVER_ERROR');
        expect(response.status).toBe(identifier.includes(String.fromCharCode(0)) ? 400 : 404);
      });
      it(`courseMemberships.removeMember ${JSON.stringify(identifier)} returns a controlled missing-member response`, async () => {
        const response = await app.request('/api/trpc/courseMemberships.removeMember', { method: 'POST', headers: { ...testAuthHeaders('actor'), 'content-type': 'application/json' }, body: JSON.stringify({ courseId: 1, userId: identifier }) }, env);
        const body = await response.text();
        expect(body).not.toContain('INTERNAL_SERVER_ERROR');
        expect(response.status).toBe(identifier.includes(String.fromCharCode(0)) ? 400 : 404);
      });
    }
  });
}
