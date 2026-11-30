import { withCourseMutation } from './course-mutation-client';
export type CourseVideoMutation = { kind: 'remove'; videoId: number } | { kind: 'reorder'; videoIds: number[] };
/** Existing video membership writes share the protected, cancellable transport. */
export async function saveCourseVideos(courseId: number, operation: CourseVideoMutation, locale: 'ja' | 'en', signal: AbortSignal) {
  return withCourseMutation(locale, signal, 'Course video update unavailable', async client => {
    if (operation.kind === 'remove') await client.memberships.removeVideo.mutate({ courseId, videoId: operation.videoId });
    else await client.memberships.reorderVideos.mutate({ courseId, videoIds: operation.videoIds });
  });
}
