import { withClient } from '../../db/pool';
import type { Bindings } from '../../types/bindings';
import type {
  YoutubeImportRepository,
  YoutubeTranscriptCacheRepository,
} from '../contracts/youtube-import-repository';

const COUNT_USER = `(SELECT count(*) FROM youtube_import_events WHERE user_id = $1 AND allowance = $3 AND created_at >= $5::timestamptz)`;
const COUNT_DAY = `(SELECT count(*) FROM youtube_import_events WHERE created_at >= $6::timestamptz)`;
const COUNT_MONTH = `(SELECT count(*) FROM youtube_import_events WHERE created_at >= $5::timestamptz)`;

export function createPostgresYoutubeImportRepository(env: Bindings): YoutubeImportRepository {
  return {
    plan: userId => withClient(env, async client => {
      const result = await client.query<{ planCode: string; subscriptionStatus: string | null; role: string; quotaSource: string }>(
        'SELECT plan_code AS "planCode", subscription_status AS "subscriptionStatus", role, quota_source AS "quotaSource" FROM users WHERE id = $1', [userId]);
      return result.rows[0] ?? null;
    }),
    reserve: input => withClient(env, async client => {
      const { caps } = input;
      // Serialize admissions so the count and insert act as one step under READ COMMITTED.
      await client.query('BEGIN');
      try {
        await client.query("SELECT pg_advisory_xact_lock(hashtext('youtube_import_events'))");
        const inserted = await client.query<{ id: string }>(`INSERT INTO youtube_import_events (user_id, youtube_video_id, allowance)
          SELECT $1, $2, $3 WHERE ($4::bigint IS NULL OR ${COUNT_USER} < $4::bigint)
            AND ($7::int IS NULL OR ${COUNT_DAY} < $7::int)
            AND ($8::int IS NULL OR ${COUNT_MONTH} < $8::int)
          RETURNING id`,
          [input.userId, input.youtubeVideoId, input.allowance, input.limit, input.periodStart, input.dayStart, caps.daily, caps.monthly]);
        if (inserted.rows[0]) {
          await client.query('COMMIT');
          return { id: Number(inserted.rows[0].id) };
        }
        const counts = await client.query<{ day: string; month: string }>(
          `SELECT (SELECT count(*) FROM youtube_import_events WHERE created_at >= $2::timestamptz) AS day,
                  (SELECT count(*) FROM youtube_import_events WHERE created_at >= $1::timestamptz) AS month`,
          [input.periodStart, input.dayStart]);
        await client.query('COMMIT');
        const row = counts.rows[0];
        if (caps.daily !== null && Number(row?.day ?? 0) >= caps.daily) return { refused: 'global_daily' as const };
        if (caps.monthly !== null && Number(row?.month ?? 0) >= caps.monthly) return { refused: 'global_monthly' as const };
        return { refused: 'user_limit' as const };
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      }
    }),
    release: id => withClient(env, async client => {
      await client.query('DELETE FROM youtube_import_events WHERE id = $1', [id]);
    }),
    used: (userId, allowance, periodStart) => withClient(env, async client => {
      const result = await client.query<{ used: string }>(
        'SELECT count(*) AS used FROM youtube_import_events WHERE user_id = $1 AND allowance = $2 AND created_at >= $3::timestamptz',
        [userId, allowance, periodStart]);
      return Number(result.rows[0]?.used ?? 0);
    }),
  };
}

export function createPostgresYoutubeTranscriptCacheRepository(env: Bindings): YoutubeTranscriptCacheRepository {
  return {
    get: (youtubeVideoId, freshAfter) => withClient(env, async client => {
      const result = await client.query<{ transcript: string; durationSeconds: number }>(
        `SELECT transcript, duration_seconds AS "durationSeconds" FROM youtube_transcript_cache
         WHERE youtube_video_id = $1 AND fetched_at >= $2::timestamptz`, [youtubeVideoId, freshAfter]);
      const row = result.rows[0];
      return row ? { transcript: row.transcript, durationSeconds: Number(row.durationSeconds) } : null;
    }),
    put: (youtubeVideoId, value) => withClient(env, async client => {
      await client.query(`INSERT INTO youtube_transcript_cache (youtube_video_id, transcript, duration_seconds, fetched_at)
        VALUES ($1, $2, $3, now())
        ON CONFLICT (youtube_video_id) DO UPDATE SET transcript = EXCLUDED.transcript,
          duration_seconds = EXCLUDED.duration_seconds, fetched_at = EXCLUDED.fetched_at`,
        [youtubeVideoId, value.transcript, value.durationSeconds]);
    }),
  };
}
