import type { PublicCourseMetricsRepository } from '../contracts/public-course-metrics';

export function createD1PublicCourseMetricsRepository(database: D1Database): PublicCourseMetricsRepository {
  return {
    async metrics(since) {
      const row = await database.prepare(`SELECT
          (SELECT count(*) FROM public_courses WHERE status = 'published') AS published,
          (SELECT count(*) FROM public_courses WHERE status = 'owner_unpublished') AS owner_unpublished,
          (SELECT count(*) FROM public_courses WHERE status = 'suspended') AS suspended,
          (SELECT count(*) FROM public_courses WHERE status = 'published' AND tier = 'owner_verified') AS owner_verified,
          (SELECT count(*) FROM public_courses WHERE status = 'published' AND tier = 'third_party') AS third_party,
          (SELECT count(*) FROM public_courses WHERE status = 'published' AND indexable = 1) AS indexable,
          (SELECT count(*) FROM public_publishers) AS publishers,
          (SELECT count(*) FROM ai_answer_attempts WHERE quota_source = 'public' AND started_at >= ?1) AS answers_started,
          (SELECT count(*) FROM ai_answer_attempts WHERE quota_source = 'public' AND status = 'completed' AND started_at >= ?1) AS answers_completed,
          (SELECT count(*) FROM youtube_import_events WHERE allowance = 'plan' AND created_at >= ?1) AS imports_plan,
          (SELECT count(*) FROM youtube_import_events WHERE allowance = 'public' AND created_at >= ?1) AS imports_public,
          (SELECT count(*) FROM public_course_reports WHERE status IN ('open', 'inquiry_sent')) AS reports_unresolved,
          (SELECT count(*) FROM public_course_reports WHERE created_at >= ?1) AS reports_received,
          (SELECT count(*) FROM channel_opt_outs WHERE verified = 1) AS opt_outs_verified,
          (SELECT count(*) FROM channel_opt_outs WHERE verified = 0) AS opt_outs_pending`)
        .bind(since).first<Record<string, number>>();
      const n = (key: string) => Number(row?.[key] ?? 0);
      return {
        courses: { published: n('published'), ownerUnpublished: n('owner_unpublished'), suspended: n('suspended'), ownerVerified: n('owner_verified'), thirdParty: n('third_party'), indexable: n('indexable') },
        publishers: n('publishers'),
        answers: { started: n('answers_started'), completed: n('answers_completed') },
        imports: { plan: n('imports_plan'), public: n('imports_public') },
        reports: { unresolved: n('reports_unresolved'), received: n('reports_received') },
        optOuts: { verified: n('opt_outs_verified'), pending: n('opt_outs_pending') },
      };
    },
  };
}
