import type { PublicCourseStatus, PublicCourseTier } from '@videoq/domain/public-course';
import { withClient } from '../../db/pool';
import type { Bindings } from '../../types/bindings';
import type { PublicCourseRepository, PublicCourseRow } from '../contracts/public-course-repository';

type PublicRecord = { course_id: string; slug: string; status: string; tier: string; indexable: boolean; published_at: Date | string; status_reason: string; status_changed_at: Date | string };
const iso = (value: Date | string) => value instanceof Date ? value.toISOString() : new Date(value).toISOString();

function mapPublicRow(row: PublicRecord): PublicCourseRow {
  return {
    courseId: Number(row.course_id), slug: row.slug, status: row.status as PublicCourseStatus, tier: row.tier as PublicCourseTier,
    indexable: row.indexable, publishedAt: iso(row.published_at), statusReason: row.status_reason, statusChangedAt: iso(row.status_changed_at),
  };
}

export function createPostgresPublicCourseRepository(env: Bindings): PublicCourseRepository {
  return {
    facts: (courseId, ownerId) => withClient(env, async client => {
      const course = (await client.query<{ owner_id: string; name: string; description: string; managed_by_lms: boolean; native_access_disabled: boolean }>(
        `SELECT user_id AS owner_id, name, description, managed_by_lms, native_access_disabled FROM video_courses
         WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)`, [courseId, ownerId])).rows[0];
      if (!course) return null;
      const videos = (await client.query<{ video_id: string; source_type: string; status: string; youtube_video_id: string; youtube_channel_id: string | null;
        youtube_embeddable: boolean | null; youtube_privacy_status: string | null; youtube_made_for_kids: boolean | null }>(
        `SELECT v.id AS video_id, v.source_type, v.status, v.youtube_video_id, v.youtube_channel_id, v.youtube_embeddable, v.youtube_privacy_status, v.youtube_made_for_kids
         FROM video_course_members m JOIN videos v ON v.id = m.video_id WHERE m.course_id = $1 ORDER BY m."order", m.id`, [courseId])).rows;
      const optedOut = (await client.query<{ channel_id: string }>(
        `SELECT DISTINCT o.channel_id FROM channel_opt_outs o JOIN videos v ON v.youtube_channel_id = o.channel_id
         JOIN video_course_members m ON m.video_id = v.id WHERE m.course_id = $1 AND o.verified`, [courseId])).rows;
      const publisher = (await client.query('SELECT 1 FROM public_publishers WHERE user_id = $1', [course.owner_id])).rowCount ?? 0;
      const current = (await client.query<PublicRecord>('SELECT * FROM public_courses WHERE course_id = $1', [courseId])).rows[0];
      return {
        ownerId: course.owner_id, name: course.name, description: course.description,
        managedByLms: course.managed_by_lms, nativeAccessDisabled: course.native_access_disabled,
        videos: videos.map(row => ({
          videoId: Number(row.video_id), sourceType: row.source_type, status: row.status, youtubeVideoId: row.youtube_video_id,
          youtubeChannelId: row.youtube_channel_id, youtubeEmbeddable: row.youtube_embeddable,
          youtubePrivacyStatus: row.youtube_privacy_status, youtubeMissing: row.youtube_privacy_status === 'missing',
          youtubeMadeForKids: row.youtube_made_for_kids,
        })),
        optedOutChannels: optedOut.map(row => row.channel_id),
        publisherAllowed: publisher > 0,
        current: current ? mapPublicRow(current) : null,
      };
    }),
    publish: ({ courseId, ownerId, slug, tier, indexable }) => withClient(env, async client => {
      const existing = (await client.query<{ status: string | null; user_id: string }>(
        'SELECT p.status, c.user_id FROM video_courses c LEFT JOIN public_courses p ON p.course_id = c.id WHERE c.id = $1', [courseId])).rows[0];
      if (!existing || existing.user_id !== ownerId) return 'not_found';
      if (existing.status === 'suspended') return 'suspended';
      try {
        await client.query(`INSERT INTO public_courses (course_id, slug, status, tier, indexable, published_at, status_reason, status_changed_at)
          VALUES ($1, $2, 'published', $3, $4, now(), '', now())
          ON CONFLICT (course_id) DO UPDATE SET slug = EXCLUDED.slug, status = 'published', tier = EXCLUDED.tier, indexable = EXCLUDED.indexable,
            published_at = CASE WHEN public_courses.status = 'published' THEN public_courses.published_at ELSE EXCLUDED.published_at END,
            status_reason = '', status_changed_at = EXCLUDED.status_changed_at
          WHERE public_courses.status <> 'suspended'`, [courseId, slug, tier, indexable]);
      } catch (error) {
        if ((error as { code?: string }).code === '23505') return 'slug_taken';
        throw error;
      }
      return 'published';
    }),
    unpublish: (courseId, ownerId, reason) => withClient(env, async client => {
      const result = await client.query(`UPDATE public_courses SET status = 'owner_unpublished', indexable = false, status_reason = $3, status_changed_at = now()
        WHERE course_id = $1 AND status = 'published'
          AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM video_courses c WHERE c.id = $1 AND c.user_id = $2))`, [courseId, ownerId, reason]);
      return (result.rowCount ?? 0) > 0;
    }),
    updateDerived: (courseId, tier, indexable) => withClient(env, async client => {
      await client.query(`UPDATE public_courses SET tier = $2, indexable = $3 WHERE course_id = $1 AND status = 'published'`, [courseId, tier, indexable]);
    }),
    publishedCourses: (afterCourseId, limit) => withClient(env, async client => {
      const rows = (await client.query<{ course_id: string; user_id: string }>(`SELECT p.course_id, c.user_id FROM public_courses p
        JOIN video_courses c ON c.id = p.course_id WHERE p.status = 'published' AND p.course_id > $1 ORDER BY p.course_id LIMIT $2`, [afterCourseId, limit])).rows;
      return rows.map(row => ({ courseId: Number(row.course_id), ownerId: row.user_id }));
    }),
    staleMetadata: (courseId, checkedBefore) => withClient(env, async client => {
      const rows = (await client.query<{ youtube_video_id: string }>(`SELECT DISTINCT v.youtube_video_id FROM video_course_members m JOIN videos v ON v.id = m.video_id
        WHERE m.course_id = $1 AND v.source_type = 'youtube' AND length(v.youtube_video_id) = 11
          AND (v.youtube_metadata_checked_at IS NULL OR v.youtube_metadata_checked_at < $2::timestamptz
            OR (v.youtube_made_for_kids IS NULL AND coalesce(v.youtube_privacy_status, '') <> 'missing'))`, [courseId, checkedBefore])).rows;
      return rows.map(row => row.youtube_video_id);
    }),
    staleStoredMetadata: (checkedBefore, limit) => withClient(env, async client => (await client.query<{ youtube_video_id: string }>(
      `SELECT youtube_video_id FROM videos
       WHERE source_type = 'youtube' AND youtube_metadata_checked_at IS NOT NULL AND youtube_metadata_checked_at < $1::timestamptz
       GROUP BY youtube_video_id ORDER BY min(youtube_metadata_checked_at) LIMIT $2`, [checkedBefore, limit])).rows.map(row => row.youtube_video_id)),
    clearExpiredMetadata: checkedBefore => withClient(env, async client => (await client.query(
      `UPDATE videos SET youtube_channel_id = NULL, youtube_embeddable = NULL, youtube_privacy_status = NULL, youtube_made_for_kids = NULL, youtube_metadata_checked_at = NULL
       WHERE youtube_metadata_checked_at IS NOT NULL AND youtube_metadata_checked_at < $1::timestamptz`, [checkedBefore])).rowCount ?? 0),
    recordMetadata: (rows, checkedAt) => withClient(env, async client => {
      for (const row of rows) {
        await client.query(`UPDATE videos SET youtube_channel_id = $2, youtube_embeddable = $3,
            youtube_privacy_status = $4, youtube_metadata_checked_at = $5::timestamptz, youtube_made_for_kids = $6
          WHERE source_type = 'youtube' AND youtube_video_id = $1`,
          [row.youtubeVideoId, row.channelId, row.missing ? null : row.embeddable, row.missing ? 'missing' : row.privacyStatus, checkedAt, row.missing ? null : row.madeForKids]);
      }
    }),
    videoFacts: (ownerId, videoIds) => withClient(env, async client => {
      if (!videoIds.length) return { videos: [], optedOutChannels: [] };
      const rows = (await client.query<{ video_id: string; source_type: string; status: string; youtube_video_id: string; youtube_channel_id: string | null;
        youtube_embeddable: boolean | null; youtube_privacy_status: string | null; youtube_made_for_kids: boolean | null }>(
        `SELECT id AS video_id, source_type, status, youtube_video_id, youtube_channel_id, youtube_embeddable, youtube_privacy_status, youtube_made_for_kids
         FROM videos WHERE user_id = $1 AND id = ANY($2::bigint[])`, [ownerId, videoIds])).rows;
      const channels = [...new Set(rows.map(row => row.youtube_channel_id).filter((id): id is string => id !== null))];
      const optedOut = channels.length ? (await client.query<{ channel_id: string }>('SELECT channel_id FROM channel_opt_outs WHERE verified AND channel_id = ANY($1::text[])', [channels])).rows : [];
      return {
        videos: rows.map(row => ({
          videoId: Number(row.video_id), sourceType: row.source_type, status: row.status, youtubeVideoId: row.youtube_video_id,
          youtubeChannelId: row.youtube_channel_id, youtubeEmbeddable: row.youtube_embeddable,
          youtubePrivacyStatus: row.youtube_privacy_status, youtubeMissing: row.youtube_privacy_status === 'missing',
          youtubeMadeForKids: row.youtube_made_for_kids,
        })),
        optedOutChannels: optedOut.map(row => row.channel_id),
      };
    }),
    resolvePublished: slug => withClient(env, async client => {
      const row = (await client.query<{ course_id: string; user_id: string; daily_answer_cap: number | null }>(
        `SELECT p.course_id, c.user_id, p.daily_answer_cap FROM public_courses p JOIN video_courses c ON c.id = p.course_id
         WHERE lower(p.slug) = lower($1) AND p.status = 'published'`, [slug])).rows[0];
      return row ? { courseId: Number(row.course_id), ownerId: row.user_id, dailyAnswerCap: row.daily_answer_cap } : null;
    }),
    answerCap: courseId => withClient(env, async client => {
      const row = (await client.query<{ daily_answer_cap: number | null }>(
        `SELECT daily_answer_cap FROM public_courses WHERE course_id = $1 AND status = 'published'`, [courseId])).rows[0];
      return row ? row.daily_answer_cap : undefined;
    }),
    indexable: limit => withClient(env, async client => {
      const rows = (await client.query<{ slug: string; last_modified: Date | string }>(`SELECT p.slug, greatest(p.status_changed_at, c.updated_at) AS last_modified
        FROM public_courses p JOIN video_courses c ON c.id = p.course_id WHERE p.status = 'published' AND p.indexable ORDER BY last_modified DESC LIMIT $1`, [limit])).rows;
      return rows.map(row => ({ slug: row.slug, lastModified: iso(row.last_modified) }));
    }),
    verifiedChannels: (userId, verifiedSince) => withClient(env, async client => (await client.query<{ channel_id: string; verified_at: Date }>(
      `SELECT channel_id, verified_at FROM youtube_channel_verifications
       WHERE user_id = $1 AND verified_at >= $2::timestamptz ORDER BY verified_at, channel_id`, [userId, verifiedSince]))
      .rows.map(row => ({ channelId: row.channel_id, verifiedAt: iso(row.verified_at) }))),
    deleteExpiredVerifications: verifiedBefore => withClient(env, async client => [...new Set((await client.query<{ user_id: string }>(
      'DELETE FROM youtube_channel_verifications WHERE verified_at < $1::timestamptz RETURNING user_id', [verifiedBefore])).rows.map(row => row.user_id))]),
    addVerifiedChannels: (userId, channelIds) => withClient(env, async client => {
      for (const channelId of channelIds) {
        await client.query(`INSERT INTO youtube_channel_verifications (user_id, channel_id) VALUES ($1, $2)
          ON CONFLICT (user_id, channel_id) DO UPDATE SET verified_at = now()`, [userId, channelId]);
      }
    }),
    removeVerifiedChannel: (userId, channelId) => withClient(env, async client =>
      ((await client.query('DELETE FROM youtube_channel_verifications WHERE user_id = $1 AND channel_id = $2', [userId, channelId])).rowCount ?? 0) > 0),
    publishedCoursesOf: ownerId => withClient(env, async client => (await client.query<{ course_id: string }>(
      `SELECT p.course_id FROM public_courses p JOIN video_courses c ON c.id = p.course_id WHERE c.user_id = $1 AND p.status = 'published' ORDER BY p.course_id`,
      [ownerId])).rows.map(row => Number(row.course_id))),
    isPublisher: userId => withClient(env, async client =>
      ((await client.query('SELECT 1 FROM public_publishers WHERE user_id = $1', [userId])).rowCount ?? 0) > 0),
    setPublisher: (userId, allowed) => withClient(env, async client => {
      if (!allowed) {
        await client.query('DELETE FROM public_publishers WHERE user_id = $1', [userId]);
        return true;
      }
      await client.query('INSERT INTO public_publishers (user_id) SELECT id FROM users WHERE id = $1 ON CONFLICT (user_id) DO NOTHING', [userId]);
      return ((await client.query('SELECT 1 FROM public_publishers WHERE user_id = $1', [userId])).rowCount ?? 0) > 0;
    }),
  };
}
