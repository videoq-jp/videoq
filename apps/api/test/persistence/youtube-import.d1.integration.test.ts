import { it } from 'vitest';
import { createD1YoutubeImportRepository, createD1YoutubeTranscriptCacheRepository } from '../../src/persistence/d1/youtube-import-repository';
import { createD1Fixture } from './d1-fixture';
import { youtubeImportConcurrencyContract, youtubeImportContract, youtubeTranscriptCacheContract } from './youtube-import-contract';

async function seeded() {
  const fixture = await createD1Fixture();
  for (const [id, plan, status] of [['owner', 'basic', 'active'], ['other', 'free', null]] as const) {
    await fixture.database.prepare(`INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes,plan_code,subscription_status)
      VALUES (?,?,?,0,0,0,0,?,?)`).bind(id, id, `${id}@example.test`, plan, status).run();
  }
  return fixture;
}

it('D1 admits YouTube imports within the allowance and caps', async () => {
  const fixture = await seeded();
  try { await youtubeImportContract(createD1YoutubeImportRepository(fixture.database)); } finally { await fixture.dispose(); }
}, 30_000);

it('D1 never admits more concurrent imports than the allowance', async () => {
  const fixture = await seeded();
  try { await youtubeImportConcurrencyContract(createD1YoutubeImportRepository(fixture.database)); } finally { await fixture.dispose(); }
}, 30_000);

it('D1 reuses fresh cached captions', async () => {
  const fixture = await seeded();
  try { await youtubeTranscriptCacheContract(createD1YoutubeTranscriptCacheRepository(fixture.database)); } finally { await fixture.dispose(); }
}, 30_000);
