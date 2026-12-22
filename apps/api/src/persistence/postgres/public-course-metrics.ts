import { withClient } from '../../db/pool';
import type { Bindings } from '../../types/bindings';
import type { PublicCourseMetricsRepository } from '../contracts/public-course-metrics';

export function createPostgresPublicCourseMetricsRepository(env: Bindings): PublicCourseMetricsRepository {
  return {
    metrics: since => withClient(env, async client => {
      const row = (await client.query<Record<string, string>>(`SELECT
          (SELECT count(*) FROM public_courses WHERE status = 'published') AS published,
          (SELECT count(*) FROM public_courses WHERE status = 'owner_unpublished') AS owner_unpublished,
          (SELECT count(*) FROM public_courses WHERE status = 'suspended') AS suspended,
          (SELECT count(*) FROM public_courses WHERE status = 'published' AND tier = 'owner_verified') AS owner_verified,
          (SELECT count(*) FROM public_courses WHERE status = 'published' AND tier = 'third_party') AS third_party,
          (SELECT count(*) FROM public_courses WHERE status = 'published' AND indexable) AS indexable,
          (SELECT count(*) FROM public_publishers) AS publishers,
          (SELECT count(*) FROM ai_answer_attempts WHERE quota_source = 'public' AND started_at >= $1::timestamptz) AS answers_started,
          (SELECT count(*) FROM ai_answer_attempts WHERE quota_source = 'public' AND status = 'completed' AND started_at >= $1::timestamptz) AS answers_completed,
          (SELECT count(*) FROM youtube_import_events WHERE allowance = 'plan' AND created_at >= $1::timestamptz) AS imports_plan,
          (SELECT count(*) FROM youtube_import_events WHERE allowance = 'public' AND created_at >= $1::timestamptz) AS imports_public,
          (SELECT count(*) FROM public_course_reports WHERE status IN ('open', 'inquiry_sent')) AS reports_unresolved,
          (SELECT count(*) FROM public_course_reports WHERE created_at >= $1::timestamptz) AS reports_received,
          (SELECT count(*) FROM channel_opt_outs WHERE verified) AS opt_outs_verified,
          (SELECT count(*) FROM channel_opt_outs WHERE NOT verified) AS opt_outs_pending`, [since])).rows[0];
      const n = (key: string) => Number(row?.[key] ?? 0);
      return {
        courses: { published: n('published'), ownerUnpublished: n('owner_unpublished'), suspended: n('suspended'), ownerVerified: n('owner_verified'), thirdParty: n('third_party'), indexable: n('indexable') },
        publishers: n('publishers'),
        answers: { started: n('answers_started'), completed: n('answers_completed') },
        imports: { plan: n('imports_plan'), public: n('imports_public') },
        reports: { unresolved: n('reports_unresolved'), received: n('reports_received') },
        optOuts: { verified: n('opt_outs_verified'), pending: n('opt_outs_pending') },
      };
    }),
  };
}
