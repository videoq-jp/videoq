import { withCourseMutation } from './course-mutation-client';
export type CourseExitAction = 'delete' | 'leave';
/** Writes use existing protected procedures, required IDs and no retry. */
export async function exitCourse(courseId: number, action: CourseExitAction, locale: 'ja' | 'en', signal: AbortSignal) {
  return withCourseMutation(locale, signal, 'Course update unavailable', async client => {
    if (action === 'delete') await client.courses.delete.mutate({ id: courseId });
    else await client.courseMemberships.leave.mutate({ courseId });
  });
}
