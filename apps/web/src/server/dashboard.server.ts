import { redirect } from 'react-router';
import { firstOwnedCourse } from '../application/course-access';
import { gettingStartedState } from '../application/getting-started';
import { requestScope } from './request-scope.server';
import { checkedQuery } from './query.server';
import { accountData } from './account.server';

const dataKey = Symbol('dashboard');

export function dashboardData() {
  const scope = requestScope();
  // Loader and ServerComponent share the read, but loaderData never contains account data.
  return scope.memo(dataKey, () => readDashboard());
}

async function readDashboard() {
  const scope = requestScope();
  const session = await scope.session();
  if (!session) throw redirect(scope.locale === 'en' ? '/en/' : '/', { headers: { 'X-Remix-Reload-Document': 'true' } });
  if (scope.locale === 'ja' && (scope.request.headers.get('Cookie') ?? '').split(';').some(part => part.trim() === 'videoq.locale=en')) throw redirect('/en/');
  // These independent reads share one API batch; no browser query waterfall.
  const [account, videos, courses, statistics] = await Promise.all([
    accountData(),
    checkedQuery(scope.rpc.videos.list.query({ limit: 5, ordering: 'uploaded_at_desc' })),
    checkedQuery(scope.rpc.courses.list.query({ limit: 1 })),
    checkedQuery(scope.rpc.videos.statusCounts.query()),
  ]);
  const ownedCourse = firstOwnedCourse(courses.data);
  const history = ownedCourse ? await checkedQuery(scope.rpc.chat.history.query({ courseId: ownedCourse.id, limit: 1, offset: 0 })) : null;
  const processing = statistics.pending + statistics.processing + statistics.indexing + statistics.uploading;
  return { session, account, videos: videos.data, courseCount: courses.meta.total, statistics, processing, ownedCourse,
    guide: gettingStartedState({ hasVideos: statistics.total > 0, hasProcessingVideos: processing > 0,
      hasCompletedVideos: statistics.completed > 0, hasCourse: ownedCourse !== null,
      hasCourseVideos: (ownedCourse?.video_count ?? 0) > 0, hasAskedQuestion: (history?.meta.total ?? 0) > 0 }) };
}

export async function dashboardLoader() {
  await dashboardData();
  return { title: requestScope().locale === 'en' ? 'Home | VideoQ' : 'ホーム | VideoQ' };
}
