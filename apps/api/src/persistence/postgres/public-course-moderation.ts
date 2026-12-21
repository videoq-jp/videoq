import { withClient } from '../../db/pool';
import type { Bindings } from '../../types/bindings';
import type {
  ChannelOptOut, PublicCourseModerationRepository, PublicCourseReport, PublicCourseReportKind, PublicCourseReportStatus,
} from '../contracts/public-course-moderation';

type ReportRow = {
  id: string; course_id: string | null; slug: string; course_status: string | null; kind: string; details: string; reporter_email: string;
  rights_holder: boolean; status: string; created_at: Date; inquiry_sent_at: Date | null; resolved_at: Date | null; resolution_note: string;
};
const iso = (value: Date | string | null) => value === null ? null : new Date(value).toISOString();
const REPORT_SELECT = `SELECT r.*, p.status AS course_status FROM public_course_reports r LEFT JOIN public_courses p ON p.course_id = r.course_id`;

function mapReport(row: ReportRow): PublicCourseReport {
  return {
    id: Number(row.id), courseId: row.course_id === null ? null : Number(row.course_id), slug: row.slug, courseStatus: row.course_status,
    kind: row.kind as PublicCourseReportKind, details: row.details, reporterEmail: row.reporter_email, rightsHolder: row.rights_holder,
    status: row.status as PublicCourseReportStatus, createdAt: iso(row.created_at)!, inquirySentAt: iso(row.inquiry_sent_at), resolvedAt: iso(row.resolved_at),
    resolutionNote: row.resolution_note,
  };
}

export function createPostgresPublicCourseModerationRepository(env: Bindings): PublicCourseModerationRepository {
  return {
    createReport: input => withClient(env, async client => {
      const row = (await client.query<{ id: string }>(`INSERT INTO public_course_reports (course_id, slug, kind, details, reporter_email, rights_holder)
        VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, [input.courseId, input.slug, input.kind, input.details, input.reporterEmail, input.rightsHolder])).rows[0];
      return Number(row.id);
    }),
    reports: ({ status, limit }) => withClient(env, async client => {
      const where = status === 'unresolved' ? `WHERE r.status IN ('open', 'inquiry_sent')` : '';
      return (await client.query<ReportRow>(`${REPORT_SELECT} ${where} ORDER BY r.created_at DESC, r.id DESC LIMIT $1`, [limit])).rows.map(mapReport);
    }),
    report: id => withClient(env, async client => {
      const row = (await client.query<ReportRow>(`${REPORT_SELECT} WHERE r.id = $1`, [id])).rows[0];
      return row ? mapReport(row) : null;
    }),
    setReportStatus: (id, status, note) => withClient(env, async client => {
      const resolved = status === 'removed' || status === 'kept' || status === 'rejected';
      const result = await client.query(`UPDATE public_course_reports SET status = $2,
          inquiry_sent_at = CASE WHEN $2 = 'inquiry_sent' THEN coalesce(inquiry_sent_at, now()) ELSE inquiry_sent_at END,
          resolved_at = CASE WHEN $3 THEN now() ELSE NULL END, resolution_note = $4
        WHERE id = $1`, [id, status, resolved, note]);
      return (result.rowCount ?? 0) > 0;
    }),
    suspendCourse: (courseId, reason) => withClient(env, async client => {
      const result = await client.query(`UPDATE public_courses SET status = 'suspended', indexable = false, status_reason = $2, status_changed_at = now()
        WHERE course_id = $1 AND status <> 'suspended'`, [courseId, reason]);
      return (result.rowCount ?? 0) > 0;
    }),
    restoreCourse: (courseId, reason) => withClient(env, async client => {
      const result = await client.query(`UPDATE public_courses SET status = 'published', status_reason = '', status_changed_at = now()
        WHERE course_id = $1 AND status = 'suspended' AND status_reason = $2`, [courseId, reason]);
      return (result.rowCount ?? 0) > 0;
    }),
    requestOptOut: ({ channelId, contactEmail, note }) => withClient(env, async client => {
      await client.query(`INSERT INTO channel_opt_outs (channel_id, contact_email, note) VALUES ($1, $2, $3)
        ON CONFLICT (channel_id) DO UPDATE SET contact_email = EXCLUDED.contact_email, note = EXCLUDED.note, requested_at = now()`, [channelId, contactEmail, note]);
    }),
    optOuts: limit => withClient(env, async client => (await client.query<{ channel_id: string; requested_at: Date; verified: boolean; verified_at: Date | null; contact_email: string; note: string }>(
      'SELECT * FROM channel_opt_outs ORDER BY verified, requested_at DESC LIMIT $1', [limit])).rows.map((row): ChannelOptOut => ({
      channelId: row.channel_id, requestedAt: iso(row.requested_at)!, verified: row.verified, verifiedAt: iso(row.verified_at),
      contactEmail: row.contact_email, note: row.note,
    }))),
    setOptOutVerified: (channelId, verified) => withClient(env, async client => {
      const result = await client.query(`UPDATE channel_opt_outs SET verified = $2, verified_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE channel_id = $1`, [channelId, verified]);
      return (result.rowCount ?? 0) > 0;
    }),
    coursesWithChannel: channelId => withClient(env, async client => (await client.query<{ course_id: string }>(
      `SELECT DISTINCT p.course_id FROM public_courses p JOIN video_course_members m ON m.course_id = p.course_id
       JOIN videos v ON v.id = m.video_id WHERE p.status = 'published' AND v.youtube_channel_id = $1`, [channelId])).rows.map(row => Number(row.course_id))),
  };
}
