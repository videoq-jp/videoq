import type {
  YoutubeImportRepository,
  YoutubeTranscriptCacheRepository,
} from '../contracts/youtube-import-repository';

const COUNT_USER = `(SELECT count(*) FROM youtube_import_events WHERE user_id = ?1 AND allowance = ?3 AND created_at >= ?5)`;
const COUNT_DAY = `(SELECT count(*) FROM youtube_import_events WHERE created_at >= ?6)`;
const COUNT_MONTH = `(SELECT count(*) FROM youtube_import_events WHERE created_at >= ?5)`;

export function createD1YoutubeImportRepository(database: D1Database): YoutubeImportRepository {
  return {
    async plan(userId) {
      const row = await database.prepare('SELECT plan_code AS planCode, subscription_status AS subscriptionStatus, role, quota_source AS quotaSource FROM users WHERE id = ?')
        .bind(userId).first<{ planCode: string; subscriptionStatus: string | null; role: string; quotaSource: string }>();
      return row ?? null;
    },
    async reserve(input) {
      const { caps } = input;
      const row = await database.prepare(`INSERT INTO youtube_import_events (user_id, youtube_video_id, allowance)
        SELECT ?1, ?2, ?3 WHERE (?4 IS NULL OR ${COUNT_USER} < ?4)
          AND (?7 IS NULL OR ${COUNT_DAY} < ?7)
          AND (?8 IS NULL OR ${COUNT_MONTH} < ?8)
        RETURNING id`)
        .bind(input.userId, input.youtubeVideoId, input.allowance, input.limit, input.periodStart, input.dayStart, caps.daily, caps.monthly)
        .first<{ id: number }>();
      if (row) return { id: Number(row.id) };
      const counts = await database.prepare(`SELECT ${COUNT_DAY} AS day, ${COUNT_MONTH} AS month`)
        .bind(null, null, null, null, input.periodStart, input.dayStart).first<{ day: number; month: number }>();
      if (caps.daily !== null && Number(counts?.day ?? 0) >= caps.daily) return { refused: 'global_daily' };
      if (caps.monthly !== null && Number(counts?.month ?? 0) >= caps.monthly) return { refused: 'global_monthly' };
      return { refused: 'user_limit' };
    },
    async release(id) {
      await database.prepare('DELETE FROM youtube_import_events WHERE id = ?').bind(id).run();
    },
    async used(userId, allowance, periodStart) {
      const row = await database.prepare('SELECT count(*) AS used FROM youtube_import_events WHERE user_id = ? AND allowance = ? AND created_at >= ?')
        .bind(userId, allowance, periodStart).first<{ used: number }>();
      return Number(row?.used ?? 0);
    },
  };
}

export function createD1YoutubeTranscriptCacheRepository(database: D1Database): YoutubeTranscriptCacheRepository {
  return {
    async get(youtubeVideoId, freshAfter) {
      const row = await database.prepare('SELECT transcript, duration_seconds AS durationSeconds FROM youtube_transcript_cache WHERE youtube_video_id = ? AND fetched_at >= ?')
        .bind(youtubeVideoId, freshAfter).first<{ transcript: string; durationSeconds: number }>();
      return row ? { transcript: row.transcript, durationSeconds: Number(row.durationSeconds) } : null;
    },
    async put(youtubeVideoId, value) {
      await database.prepare(`INSERT INTO youtube_transcript_cache (youtube_video_id, transcript, duration_seconds, fetched_at)
        VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        ON CONFLICT (youtube_video_id) DO UPDATE SET transcript = excluded.transcript,
          duration_seconds = excluded.duration_seconds, fetched_at = excluded.fetched_at`)
        .bind(youtubeVideoId, value.transcript, value.durationSeconds).run();
    },
  };
}
