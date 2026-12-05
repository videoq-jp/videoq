import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { firstOwnedCourse } from '@/application/course-access';
import { trpc } from '@/lib/trpc';
import { GettingStartedGuide } from './GettingStartedGuide';
import { BrowseDisclosure } from '../browse/BrowseDisclosure';
import { Button } from '../ui/button';
import { MessageAlert } from '../common/MessageAlert';

/** The guide uses unfiltered account progress, never a filtered library result. */
export function LibraryGettingStarted({ userId, onUpload }: { userId?: string; onUpload: () => void }) {
  const { t } = useTranslation();
  const counts = useQuery(trpc.videos.statusCounts.queryOptions(undefined, { enabled: !!userId, staleTime: 30_000 }));
  const courses = useQuery(trpc.courses.list.queryOptions({ limit: 1 }, { enabled: !!userId }));
  const owned = firstOwnedCourse(courses.data?.data);
  const history = useQuery(trpc.chat.history.queryOptions({ courseId: owned?.id ?? 0, limit: 1, offset: 0 }, { enabled: !!userId && !!owned }));
  if (!userId) return null;
  if (counts.isError || courses.isError || (owned && history.isError)) return <div className="mb-6"><BrowseDisclosure title={t('home.gettingStarted.title')}>
    <MessageAlert type="error" iconLabel={t('common.notificationTypes.error')} message={t('common.messages.connectionFailed')} />
    <Button className="mt-4" variant="outline" disabled={counts.isFetching || courses.isFetching || history.isFetching}
      onClick={() => { void counts.refetch({ cancelRefetch: false }); void courses.refetch({ cancelRefetch: false }); if (owned) void history.refetch({ cancelRefetch: false }); }}>{t('settings.retry')}</Button>
  </BrowseDisclosure></div>;
  if (!counts.data || !courses.data || (owned && !history.data)) return null;
  const data = counts.data;
  return <GettingStartedGuide key={userId} collapsed userId={userId} onUpload={onUpload} courseHref={owned ? `/videos/courses/${owned.id}` : null}
    progress={{ hasVideos: data.total > 0, hasCompletedVideos: data.completed > 0,
      hasProcessingVideos: data.pending + data.processing + data.indexing + data.uploading > 0,
      hasCourse: !!owned, hasCourseVideos: (owned?.video_count ?? 0) > 0, hasAskedQuestion: (history.data?.meta.total ?? 0) > 0 }} />;
}
