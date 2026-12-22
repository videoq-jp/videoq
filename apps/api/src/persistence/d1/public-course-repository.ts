import type { PublicCourseStatus, PublicCourseTier } from '@videoq/domain/public-course';
import type { PublicCourseRepository, PublicCourseRow } from '../contracts/public-course-repository';

type CourseRecord = { owner_id: string; name: string; description: string; managed_by_lms: number; native_access_disabled: number };
type VideoRecord = {
  video_id: number; source_type: string; status: string; youtube_video_id: string; youtube_channel_id: string | null;
  youtube_embeddable: number | null; youtube_privacy_status: string | null; youtube_made_for_kids: number | null; youtube_description_missing_at: string | null;
};
type PublicRecord = { course_id: number; slug: string; status: string; tier: string; indexable: number; published_at: string; status_reason: string; status_changed_at: string };

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

function mapVideo(row: VideoRecord) {
  return {
    videoId: Number(row.video_id), sourceType: row.source_type, status: row.status, youtubeVideoId: row.youtube_video_id,
    youtubeChannelId: row.youtube_channel_id, youtubeEmbeddable: row.youtube_embeddable === null ? null : Boolean(row.youtube_embeddable),
    youtubePrivacyStatus: row.youtube_privacy_status, youtubeMissing: row.youtube_privacy_status === 'missing',
    youtubeMadeForKids: row.youtube_made_for_kids === null ? null : Boolean(row.youtube_made_for_kids),
  };
}

export function mapPublicRow(row: PublicRecord): PublicCourseRow {
  return {
    courseId: Number(row.course_id), slug: row.slug, status: row.status as PublicCourseStatus, tier: row.tier as PublicCourseTier,
    indexable: Boolean(row.indexable), publishedAt: row.published_at, statusReason: row.status_reason, statusChangedAt: row.status_changed_at,
  };
}

export function createD1PublicCourseRepository(database: D1Database): PublicCourseRepository {
  return {
    async facts(courseId, ownerId) {
      const course = await database.prepare(`SELECT user_id AS owner_id, name, description, managed_by_lms, native_access_disabled
        FROM video_courses WHERE id = ?1 AND (?2 IS NULL OR user_id = ?2)`).bind(courseId, ownerId).first<CourseRecord>();
      if (!course) return null;
      const [videos, optedOut, publisher, currentResult] = await database.batch<unknown>([
        database.prepare(`SELECT v.id AS video_id, v.source_type, v.status, v.youtube_video_id, v.youtube_channel_id, v.youtube_embeddable,
            v.youtube_privacy_status, v.youtube_made_for_kids, v.youtube_description_missing_at
          FROM video_course_members m JOIN videos v ON v.id = m.video_id WHERE m.course_id = ? ORDER BY m."order", m.id`).bind(courseId),
        database.prepare(`SELECT DISTINCT o.channel_id FROM channel_opt_outs o JOIN videos v ON v.youtube_channel_id = o.channel_id
          JOIN video_course_members m ON m.video_id = v.id WHERE m.course_id = ? AND o.verified = 1`).bind(courseId),
        database.prepare('SELECT 1 AS allowed FROM public_publishers WHERE user_id = ?').bind(course.owner_id),
        database.prepare('SELECT * FROM public_courses WHERE course_id = ?').bind(courseId),
      ]);
      const current = (currentResult.results[0] ?? null) as PublicRecord | null;
      return {
        ownerId: course.owner_id, name: course.name, description: course.description,
        managedByLms: Boolean(course.managed_by_lms), nativeAccessDisabled: Boolean(course.native_access_disabled),
        videos: (videos.results as VideoRecord[]).map(mapVideo),
        optedOutChannels: (optedOut.results as { channel_id: string }[]).map(row => row.channel_id),
        publisherAllowed: publisher.results.length > 0,
        current: current ? mapPublicRow(current) : null,
      };
    },
    async publish({ courseId, ownerId, slug, tier, indexable }) {
      const existing = await database.prepare(`SELECT p.status, c.user_id FROM video_courses c LEFT JOIN public_courses p ON p.course_id = c.id WHERE c.id = ?`)
        .bind(courseId).first<{ status: string | null; user_id: string }>();
      if (!existing || existing.user_id !== ownerId) return 'not_found';
      if (existing.status === 'suspended') return 'suspended';
      try {
        await database.prepare(`INSERT INTO public_courses (course_id, slug, status, tier, indexable, published_at, status_reason, status_changed_at)
          VALUES (?1, ?2, 'published', ?3, ?4, ${NOW}, '', ${NOW})
          ON CONFLICT (course_id) DO UPDATE SET slug = excluded.slug, status = 'published', tier = excluded.tier, indexable = excluded.indexable,
            published_at = CASE WHEN public_courses.status = 'published' THEN public_courses.published_at ELSE excluded.published_at END,
            status_reason = '', status_changed_at = excluded.status_changed_at
          WHERE public_courses.status <> 'suspended'`).bind(courseId, slug, tier, indexable ? 1 : 0).run();
      } catch (error) {
        if (String(error).includes('UNIQUE')) return 'slug_taken';
        throw error;
      }
      return 'published';
    },
    async unpublish(courseId, ownerId, reason) {
      const result = await database.prepare(`UPDATE public_courses SET status = 'owner_unpublished', indexable = 0, status_reason = ?3, status_changed_at = ${NOW}
        WHERE course_id = ?1 AND status = 'published'
          AND (?2 IS NULL OR EXISTS (SELECT 1 FROM video_courses c WHERE c.id = ?1 AND c.user_id = ?2))`).bind(courseId, ownerId, reason).run();
      return (result.meta.changes ?? 0) > 0;
    },
    async updateDerived(courseId, tier, indexable) {
      await database.prepare('UPDATE public_courses SET tier = ?, indexable = ? WHERE course_id = ? AND status = \'published\'')
        .bind(tier, indexable ? 1 : 0, courseId).run();
    },
    async publishedCourses(afterCourseId, limit) {
      const { results } = await database.prepare(`SELECT p.course_id, c.user_id FROM public_courses p JOIN video_courses c ON c.id = p.course_id
        WHERE p.status = 'published' AND p.course_id > ? ORDER BY p.course_id LIMIT ?`).bind(afterCourseId, limit).all<{ course_id: number; user_id: string }>();
      return results.map(row => ({ courseId: Number(row.course_id), ownerId: row.user_id }));
    },
    async staleMetadata(courseId, checkedBefore) {
      const { results } = await database.prepare(`SELECT DISTINCT v.youtube_video_id FROM video_course_members m JOIN videos v ON v.id = m.video_id
        WHERE m.course_id = ? AND v.source_type = 'youtube' AND length(v.youtube_video_id) = 11
          AND (v.youtube_metadata_checked_at IS NULL OR v.youtube_metadata_checked_at < ?
            OR (v.youtube_made_for_kids IS NULL AND coalesce(v.youtube_privacy_status, '') <> 'missing'))`).bind(courseId, checkedBefore).all<{ youtube_video_id: string }>();
      return results.map(row => row.youtube_video_id);
    },
    async staleStoredMetadata(checkedBefore, limit) {
      const { results } = await database.prepare(`SELECT youtube_video_id FROM videos
        WHERE source_type = 'youtube' AND youtube_metadata_checked_at IS NOT NULL AND youtube_metadata_checked_at < ?
        GROUP BY youtube_video_id ORDER BY min(youtube_metadata_checked_at) LIMIT ?`).bind(checkedBefore, limit).all<{ youtube_video_id: string }>();
      return results.map(row => row.youtube_video_id);
    },
    async clearExpiredMetadata(checkedBefore) {
      const result = await database.prepare(`UPDATE videos SET youtube_channel_id = NULL, youtube_embeddable = NULL,
          youtube_privacy_status = NULL, youtube_made_for_kids = NULL, youtube_metadata_checked_at = NULL
        WHERE youtube_metadata_checked_at IS NOT NULL AND youtube_metadata_checked_at < ?`).bind(checkedBefore).run();
      return result.meta.changes ?? 0;
    },
    async recordMetadata(rows, checkedAt) {
      if (!rows.length) return;
      await database.batch(rows.map(row => database.prepare(`UPDATE videos SET youtube_channel_id = ?2,
          youtube_embeddable = ?3, youtube_privacy_status = ?4, youtube_metadata_checked_at = ?5, youtube_made_for_kids = ?6
        WHERE source_type = 'youtube' AND youtube_video_id = ?1`)
        .bind(row.youtubeVideoId, row.channelId, row.missing || row.embeddable === null ? null : Number(row.embeddable), row.missing ? 'missing' : row.privacyStatus, checkedAt,
          row.missing || row.madeForKids === null ? null : Number(row.madeForKids))));
    },
    async videoFacts(ownerId, videoIds) {
      if (!videoIds.length) return { videos: [], optedOutChannels: [] };
      const placeholders = videoIds.map(() => '?').join(',');
      const { results } = await database.prepare(`SELECT id AS video_id, source_type, status, youtube_video_id, youtube_channel_id, youtube_embeddable,
          youtube_privacy_status, youtube_made_for_kids, youtube_description_missing_at FROM videos WHERE user_id = ? AND id IN (${placeholders})`)
        .bind(ownerId, ...videoIds).all<VideoRecord>();
      const channels = [...new Set(results.map(row => row.youtube_channel_id).filter((id): id is string => id !== null))];
      const optedOut = channels.length ? (await database.prepare(`SELECT channel_id FROM channel_opt_outs WHERE verified = 1 AND channel_id IN (${channels.map(() => '?').join(',')})`)
        .bind(...channels).all<{ channel_id: string }>()).results.map(row => row.channel_id) : [];
      return { videos: results.map(mapVideo), optedOutChannels: optedOut };
    },
    async resolvePublished(slug) {
      const row = await database.prepare(`SELECT p.course_id, c.user_id, p.daily_answer_cap FROM public_courses p JOIN video_courses c ON c.id = p.course_id
        WHERE lower(p.slug) = lower(?) AND p.status = 'published'`).bind(slug).first<{ course_id: number; user_id: string; daily_answer_cap: number | null }>();
      return row ? { courseId: Number(row.course_id), ownerId: row.user_id, dailyAnswerCap: row.daily_answer_cap === null ? null : Number(row.daily_answer_cap) } : null;
    },
    async answerCap(courseId) {
      const row = await database.prepare(`SELECT daily_answer_cap FROM public_courses WHERE course_id = ? AND status = 'published'`)
        .bind(courseId).first<{ daily_answer_cap: number | null }>();
      return row ? (row.daily_answer_cap === null ? null : Number(row.daily_answer_cap)) : undefined;
    },
    async indexable(limit) {
      const { results } = await database.prepare(`SELECT p.slug, max(p.status_changed_at, c.updated_at) AS last_modified FROM public_courses p
        JOIN video_courses c ON c.id = p.course_id WHERE p.status = 'published' AND p.indexable = 1 ORDER BY last_modified DESC LIMIT ?`)
        .bind(limit).all<{ slug: string; last_modified: string }>();
      return results.map(row => ({ slug: row.slug, lastModified: new Date(row.last_modified).toISOString() }));
    },
    async verifiedChannels(userId, verifiedSince) {
      const { results } = await database.prepare(`SELECT channel_id, verified_at FROM youtube_channel_verifications
        WHERE user_id = ? AND verified_at >= ? ORDER BY verified_at, channel_id`)
        .bind(userId, verifiedSince).all<{ channel_id: string; verified_at: string }>();
      return results.map(row => ({ channelId: row.channel_id, verifiedAt: row.verified_at }));
    },
    async deleteExpiredVerifications(verifiedBefore) {
      const { results } = await database.prepare('DELETE FROM youtube_channel_verifications WHERE verified_at < ? RETURNING user_id')
        .bind(verifiedBefore).all<{ user_id: string }>();
      return [...new Set(results.map(row => row.user_id))];
    },
    async addVerifiedChannels(userId, channelIds) {
      if (!channelIds.length) return;
      await database.batch(channelIds.map(channelId => database.prepare(`INSERT INTO youtube_channel_verifications (user_id, channel_id) VALUES (?, ?)
        ON CONFLICT (user_id, channel_id) DO UPDATE SET verified_at = excluded.verified_at`).bind(userId, channelId)));
    },
    async removeVerifiedChannel(userId, channelId) {
      const result = await database.prepare('DELETE FROM youtube_channel_verifications WHERE user_id = ? AND channel_id = ?').bind(userId, channelId).run();
      return (result.meta.changes ?? 0) > 0;
    },
    async publishedCoursesOf(ownerId) {
      const { results } = await database.prepare(`SELECT p.course_id FROM public_courses p JOIN video_courses c ON c.id = p.course_id
        WHERE c.user_id = ? AND p.status = 'published' ORDER BY p.course_id`).bind(ownerId).all<{ course_id: number }>();
      return results.map(row => Number(row.course_id));
    },
    async isPublisher(userId) {
      return (await database.prepare('SELECT 1 AS allowed FROM public_publishers WHERE user_id = ?').bind(userId).first()) !== null;
    },
    async setPublisher(userId, allowed) {
      if (!allowed) {
        await database.prepare('DELETE FROM public_publishers WHERE user_id = ?').bind(userId).run();
        return true;
      }
      const result = await database.prepare('INSERT INTO public_publishers (user_id) SELECT id FROM users WHERE id = ? ON CONFLICT (user_id) DO NOTHING').bind(userId).run();
      return (result.meta.changes ?? 0) > 0 || (await database.prepare('SELECT 1 FROM public_publishers WHERE user_id = ?').bind(userId).first()) !== null;
    },
  };
}
