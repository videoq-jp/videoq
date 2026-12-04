import { firstOwnedCourse } from '../application/course-access';
import { gettingStartedState } from '../application/getting-started';
import { requestScope } from './request-scope.server';
import { checkedQuery } from './query.server';

export async function libraryGuideData() {
  const scope = requestScope();
  const [statistics, courses] = await Promise.all([
    checkedQuery(scope.rpc.videos.statusCounts.query()),
    checkedQuery(scope.rpc.courses.list.query({ limit: 1 })),
  ]);
  const ownedCourse = firstOwnedCourse(courses.data);
  const history = ownedCourse ? await checkedQuery(scope.rpc.chat.history.query({ courseId: ownedCourse.id, limit: 1, offset: 0 })) : null;
  return { ownedCourse, guide: gettingStartedState({ hasVideos: statistics.total > 0,
    hasProcessingVideos: statistics.pending + statistics.processing + statistics.indexing + statistics.uploading > 0,
    hasCompletedVideos: statistics.completed > 0, hasCourse: !!ownedCourse,
    hasCourseVideos: (ownedCourse?.video_count ?? 0) > 0, hasAskedQuestion: (history?.meta.total ?? 0) > 0 }) };
}
