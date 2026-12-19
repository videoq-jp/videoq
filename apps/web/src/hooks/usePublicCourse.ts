import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PublicCourseState } from '@/lib/api-types';
import { features } from '@/lib/deployment';
import { trpc } from '@/lib/trpc';

/** Whether the owner may manage a public course; the API answers NOT_FOUND while the feature is off (#2175). */
export function usePublicCoursesAvailable(courseId: number | null, canManage: boolean): boolean {
  const status = useQuery({
    ...trpc.publicCourses.status.queryOptions({ courseId: courseId ?? 0 }),
    enabled: features.youtube && canManage && !!courseId, retry: false,
  });
  return status.isSuccess;
}

export function usePublicCourse(courseId: number, enabled: boolean) {
  const queryClient = useQueryClient();
  const status = useQuery({ ...trpc.publicCourses.status.queryOptions({ courseId }), enabled });
  const setState = (state: PublicCourseState) => queryClient.setQueryData(trpc.publicCourses.status.queryKey({ courseId }), state);
  const publish = useMutation(trpc.publicCourses.publish.mutationOptions({ onSuccess: setState }));
  const unpublish = useMutation(trpc.publicCourses.unpublish.mutationOptions({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: trpc.publicCourses.status.queryKey({ courseId }) }),
  }));
  return { status, publish, unpublish };
}

/** Notices about a public course and channel opt-out requests from anyone (#2179). */
export function usePublicCourseNotices() {
  const report = useMutation(trpc.publicCourses.report.mutationOptions());
  const optOut = useMutation(trpc.publicCourses.requestChannelOptOut.mutationOptions());
  return { report, optOut };
}

/** Channels the user proved they own through YouTube OAuth (#2176). */
export function useYoutubeChannels(enabled: boolean) {
  const queryClient = useQueryClient();
  const channels = useQuery({ ...trpc.account.youtubeChannels.queryOptions(), enabled: features.youtube && enabled });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: trpc.account.youtubeChannels.queryKey() });
  const remove = useMutation(trpc.account.removeYoutubeChannel.mutationOptions({ onSuccess: invalidate }));
  const optOut = useMutation(trpc.account.optOutYoutubeChannel.mutationOptions({ onSuccess: invalidate }));
  return { channels, remove, optOut };
}
