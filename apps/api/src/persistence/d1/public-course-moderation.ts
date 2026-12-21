import type {
  ChannelOptOut, PublicCourseModerationRepository, PublicCourseReport, PublicCourseReportKind, PublicCourseReportStatus,
} from '../contracts/public-course-moderation';

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;
type ReportRow = {
  id: number; course_id: number | null; slug: string; course_status: string | null; kind: string; details: string; reporter_email: string;
  rights_holder: number; status: string; created_at: string; inquiry_sent_at: string | null; resolved_at: string | null; resolution_note: string;
};
const REPORT_SELECT = `SELECT r.*, p.status AS course_status FROM public_course_reports r LEFT JOIN public_courses p ON p.course_id = r.course_id`;

function mapReport(row: ReportRow): PublicCourseReport {
  return {
    id: Number(row.id), courseId: row.course_id === null ? null : Number(row.course_id), slug: row.slug, courseStatus: row.course_status,
    kind: row.kind as PublicCourseReportKind, details: row.details, reporterEmail: row.reporter_email, rightsHolder: Boolean(row.rights_holder),
    status: row.status as PublicCourseReportStatus, createdAt: row.created_at, inquirySentAt: row.inquiry_sent_at, resolvedAt: row.resolved_at,
    resolutionNote: row.resolution_note,
  };
}

export function createD1PublicCourseModerationRepository(database: D1Database): PublicCourseModerationRepository {
  return {
    async createReport(input) {
      const row = await database.prepare(`INSERT INTO public_course_reports (course_id, slug, kind, details, reporter_email, rights_holder)
        VALUES (?, ?, ?, ?, ?, ?) RETURNING id`)
        .bind(input.courseId, input.slug, input.kind, input.details, input.reporterEmail, input.rightsHolder ? 1 : 0).first<{ id: number }>();
      return Number(row!.id);
    },
    async reports({ status, limit }) {
      const where = status === 'unresolved' ? `WHERE r.status IN ('open', 'inquiry_sent')` : '';
      const { results } = await database.prepare(`${REPORT_SELECT} ${where} ORDER BY r.created_at DESC, r.id DESC LIMIT ?`).bind(limit).all<ReportRow>();
      return results.map(mapReport);
    },
    async report(id) {
      const row = await database.prepare(`${REPORT_SELECT} WHERE r.id = ?`).bind(id).first<ReportRow>();
      return row ? mapReport(row) : null;
    },
    async setReportStatus(id, status, note) {
      const resolved = status === 'removed' || status === 'kept' || status === 'rejected';
      const result = await database.prepare(`UPDATE public_course_reports SET status = ?2,
          inquiry_sent_at = CASE WHEN ?2 = 'inquiry_sent' THEN coalesce(inquiry_sent_at, ${NOW}) ELSE inquiry_sent_at END,
          resolved_at = CASE WHEN ?3 THEN ${NOW} ELSE NULL END,
          resolution_note = ?4
        WHERE id = ?1`).bind(id, status, resolved ? 1 : 0, note).run();
      return (result.meta.changes ?? 0) > 0;
    },
    async suspendCourse(courseId, reason) {
      const result = await database.prepare(`UPDATE public_courses SET status = 'suspended', indexable = 0, status_reason = ?, status_changed_at = ${NOW}
        WHERE course_id = ? AND status <> 'suspended'`).bind(reason, courseId).run();
      return (result.meta.changes ?? 0) > 0;
    },
    async restoreCourse(courseId, reason) {
      const result = await database.prepare(`UPDATE public_courses SET status = 'published', status_reason = '', status_changed_at = ${NOW}
        WHERE course_id = ? AND status = 'suspended' AND status_reason = ?`).bind(courseId, reason).run();
      return (result.meta.changes ?? 0) > 0;
    },
    async requestOptOut({ channelId, contactEmail, note }) {
      await database.prepare(`INSERT INTO channel_opt_outs (channel_id, contact_email, note) VALUES (?, ?, ?)
        ON CONFLICT (channel_id) DO UPDATE SET contact_email = excluded.contact_email, note = excluded.note, requested_at = excluded.requested_at`)
        .bind(channelId, contactEmail, note).run();
    },
    async optOuts(limit) {
      const { results } = await database.prepare(`SELECT * FROM channel_opt_outs ORDER BY verified, requested_at DESC LIMIT ?`).bind(limit)
        .all<{ channel_id: string; requested_at: string; verified: number; verified_at: string | null; contact_email: string; note: string }>();
      return results.map((row): ChannelOptOut => ({
        channelId: row.channel_id, requestedAt: row.requested_at, verified: Boolean(row.verified), verifiedAt: row.verified_at,
        contactEmail: row.contact_email, note: row.note,
      }));
    },
    async setOptOutVerified(channelId, verified) {
      const result = await database.prepare(`UPDATE channel_opt_outs SET verified = ?, verified_at = CASE WHEN ? THEN ${NOW} ELSE NULL END WHERE channel_id = ?`)
        .bind(verified ? 1 : 0, verified ? 1 : 0, channelId).run();
      return (result.meta.changes ?? 0) > 0;
    },
    async coursesWithChannel(channelId) {
      const { results } = await database.prepare(`SELECT DISTINCT p.course_id FROM public_courses p JOIN video_course_members m ON m.course_id = p.course_id
        JOIN videos v ON v.id = m.video_id WHERE p.status = 'published' AND v.youtube_channel_id = ?`).bind(channelId).all<{ course_id: number }>();
      return results.map(row => Number(row.course_id));
    },
  };
}
