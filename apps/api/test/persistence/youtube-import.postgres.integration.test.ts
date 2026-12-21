import { readFileSync } from 'node:fs';
import { it } from 'vitest';
import { createPostgresYoutubeImportRepository, createPostgresYoutubeTranscriptCacheRepository } from '../../src/persistence/postgres/youtube-import-repository';
import type { Bindings } from '../../src/types/bindings';
import { isolatedPostgres } from './isolated-postgres';
import { youtubeImportConcurrencyContract, youtubeImportContract, youtubeTranscriptCacheContract } from './youtube-import-contract';

const url = process.env.PERSISTENCE_TEST_DATABASE_URL;

async function seeded() {
  const fixture = await isolatedPostgres(url!);
  await fixture.pool.query(`CREATE TABLE users(id text PRIMARY KEY, plan_code text NOT NULL, subscription_status text, role text NOT NULL DEFAULT 'user', quota_source text NOT NULL DEFAULT 'plan')`);
  await fixture.pool.query(String(readFileSync(new URL('../../drizzle/0073_youtube_imports.sql', import.meta.url), 'utf8')).replaceAll('"public".', ''));
  await fixture.pool.query(`INSERT INTO users VALUES ('owner','basic','active'),('other','free',NULL)`);
  return fixture;
}

(url ? it : it.skip)('PostgreSQL admits YouTube imports within the allowance and caps', async () => {
  const { pool, dispose } = await seeded();
  try { await youtubeImportContract(createPostgresYoutubeImportRepository({ DATABASE_POOL: pool } as Bindings)); } finally { await dispose(); }
});

(url ? it : it.skip)('PostgreSQL never admits more concurrent imports than the allowance', async () => {
  const { pool, dispose } = await seeded();
  try { await youtubeImportConcurrencyContract(createPostgresYoutubeImportRepository({ DATABASE_POOL: pool } as Bindings)); } finally { await dispose(); }
});

(url ? it : it.skip)('PostgreSQL reuses fresh cached captions', async () => {
  const { pool, dispose } = await seeded();
  try { await youtubeTranscriptCacheContract(createPostgresYoutubeTranscriptCacheRepository({ DATABASE_POOL: pool } as Bindings)); } finally { await dispose(); }
});
