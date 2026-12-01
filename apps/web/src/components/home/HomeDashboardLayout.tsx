import { features } from "@/lib/deployment";
import { useMemo } from 'react';
import { Link, useI18nNavigate, useLocale } from '@/lib/i18n';
import type { User } from '@/lib/api';
import type { useHomePageData } from '@/hooks/useHomePageData';
import type { useVideoStatusCounts } from '@/hooks/useVideoStats';
import { InlineLoading } from '@/components/common/InlineLoading';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { MessageAlert } from '@/components/common/MessageAlert';
import { AppPageHeader } from '@/components/layout/AppPageHeader';
import { Button } from '@/components/ui/button';
import {
  MenuListItemButton,
  menuListItemVariants,
} from '@/components/ui/menu-list';
import { UtilityLink } from '@/components/ui/utility-link';
import { formatDate, getStatusLabel } from '@/lib/utils/video';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/digital-agency/cn';
import { Upload } from 'lucide-react';
import { DashboardActions, DashboardRecentVideos, DashboardStats, DashboardUsage } from './DashboardSections';
import { GettingStartedGuide } from '@/components/home/GettingStartedGuide';

interface HomeDashboardLayoutProps {
  currentUser: User | null;
  username?: string;
  isLoading: boolean;
  data: ReturnType<typeof useHomePageData>;
  statistics: ReturnType<typeof useVideoStatusCounts>;
}

export function HomeDashboardLayout({ currentUser, username, isLoading, data, statistics }: HomeDashboardLayoutProps) {
  const navigate = useI18nNavigate();
  const { t } = useTranslation();
  const locale = useLocale();
  const usageSource: Partial<User> = currentUser ?? {};
  const { videos, courseCount, ownedCourse, hasCourseQuestions, isCourseQuestionsLoading, isVideosLoading, isCoursesLoading } = data;
  const { stats: videoStats, isLoading: isVideoStatsLoading } = statistics;
  const recentVideos = videos;

  const usageItems = useMemo(() => {
    const formatBytesToGb = (bytes?: number | null) => {
      if (bytes == null) return '0.0';
      return (bytes / 1024 ** 3).toFixed(bytes >= 10 * 1024 ** 3 ? 0 : 1);
    };
    const formatSecondsToMinutes = (seconds?: number | null) => {
      if (seconds == null) return 0;
      return Math.ceil(seconds / 60);
    };

    return [
      {
        label: t('quota.usage.storage'),
        value: formatBytesToGb(usageSource.used_storage_bytes),
        limit:
          usageSource.storage_limit_bytes == null
            ? null
            : formatBytesToGb(usageSource.storage_limit_bytes),
        unit: t('quota.usage.gb'),
      },
      {
        label: t('quota.usage.monthlyUpload'),
        value: formatBytesToGb(usageSource.used_upload_bytes),
        limit: usageSource.monthly_upload_limit_bytes == null ? null : formatBytesToGb(usageSource.monthly_upload_limit_bytes),
        unit: t('quota.usage.gb'),
      },
      {
        label: t('quota.usage.transcription'),
        value: String(formatSecondsToMinutes(usageSource.used_processing_seconds)),
        limit:
          usageSource.processing_limit_seconds == null
            ? null
            : String(formatSecondsToMinutes(usageSource.processing_limit_seconds)),
        unit: t('quota.usage.min'),
      },
      {
        label: t('quota.usage.aiAnswers'),
        value: String(usageSource.used_ai_answers ?? 0),
        limit:
          usageSource.ai_answers_limit == null
            ? null
            : String(usageSource.ai_answers_limit),
      },
    ];
  }, [
    usageSource.ai_answers_limit,
    usageSource.storage_limit_bytes,
    usageSource.used_ai_answers,
    usageSource.used_processing_seconds,
    usageSource.used_storage_bytes,
    usageSource.used_upload_bytes,
    usageSource.monthly_upload_limit_bytes,
    usageSource.processing_limit_seconds,
    t,
  ]);

  const inProgressCount = videoStats.processing + videoStats.pending + videoStats.indexing + videoStats.uploading;

  const statsItems = [
    { label: t('home.stats.totalVideos'), value: videoStats.total, loading: isVideoStatsLoading },
    { label: t('home.stats.analysisCompleted'), value: videoStats.completed, loading: isVideoStatsLoading },
    { label: t('home.stats.processing'), value: inProgressCount, loading: isVideoStatsLoading },
    { label: t('home.stats.courses'), value: courseCount, loading: isCoursesLoading },
  ];

  const actionItems = [
    {
      title: t('home.actions.upload.title'),
      description: null,
      onClick: () => navigate('/videos?upload=true'),
    },
    {
      title: t('home.actions.library.title'),
      description: isVideoStatsLoading ? <InlineLoading /> : t('home.actions.library.descriptionLong', { count: videoStats.total }),
      onClick: () => navigate('/videos'),
    },
    {
      title: t('home.actions.courses.title'),
      description: isCoursesLoading ? <InlineLoading /> : t('home.actions.courses.descriptionLong', { count: courseCount }),
      onClick: () => navigate('/videos/courses'),
    },
  ];

  return (
    <>
      <AppPageHeader
        badge={t('home.welcome.badge')}
        title={t('home.welcome.greeting', { username: currentUser?.username ?? username })}
        description={t('home.welcome.dailyMotivation')}
        action={(
          <Button
            variant="solid"
            size="md"
            onClick={() => navigate('/videos?upload=true')}
            className="shrink-0"
          >
            <Upload className="mr-2 h-4 w-4" />
            {t('home.actions.upload.title')}
          </Button>
        )}
      />

      {/* Wait for the counts and question history so the wrong step does not flash. */}
      {currentUser && !isLoading && !isVideoStatsLoading && !isCoursesLoading && !isCourseQuestionsLoading && (
        <GettingStartedGuide
          userId={currentUser.id}
          progress={{
            hasVideos: videoStats.total > 0,
            hasProcessingVideos: inProgressCount > 0,
            hasCompletedVideos: videoStats.completed > 0,
            hasCourse: ownedCourse !== null,
            hasCourseVideos: (ownedCourse?.video_count ?? 0) > 0,
            hasAskedQuestion: hasCourseQuestions,
          }}
          courseHref={ownedCourse ? `/videos/courses/${ownedCourse.id}` : null}
          onUpload={() => navigate('/videos?upload=true')}
        />
      )}

      {(isVideoStatsLoading || videoStats.total > 0) && <DashboardStats title={t('home.stats.summaryTitle')} items={statsItems.map(item => ({ label: item.label, value: item.loading ? <InlineLoading className="min-w-28" /> : item.value }))} />}
      <DashboardActions title={t('home.actions.sectionTitle')} items={actionItems} renderAction={(index, children) => <MenuListItemButton type="box" size="regular" onClick={actionItems[index].onClick} className="w-full flex-col items-start gap-1 py-4">{children}</MenuListItemButton>} />
      <DashboardUsage title={t('home.usage.title')} description={t('home.usage.description')} items={usageItems} unlimitedLabel={t('quota.usage.unlimited')} loading={isLoading ? <InlineLoading /> : undefined}
        notice={currentUser?.is_over_quota ? <MessageAlert type="error" message={t('quota.errors.overQuota')} /> : undefined}
        upgrade={features.billing && currentUser && (currentUser.plan_code ?? 'free') === 'free' ? <Button asChild variant="outline"><Link href="/pricing">{t('home.usage.upgrade')}</Link></Button> : undefined}
      />
      {(isVideosLoading || recentVideos.length > 0) && <DashboardRecentVideos title={t('home.recentVideos.title')} viewAll={<UtilityLink asChild><Link href="/videos">{t('home.recentVideos.viewAll')}</Link></UtilityLink>}
        videos={recentVideos.map(video => ({ id: video.id, title: video.title, detail: <>{t(getStatusLabel(video.status))}<span className="mx-2 text-solid-gray-300">|</span>{formatDate(video.uploaded_at, 'full', locale)}</> }))}
        loading={isVideosLoading ? <LoadingSpinner /> : undefined}
        renderLink={(id, children) => <Link href={`/videos/${id}`} className={cn(menuListItemVariants(), 'w-full justify-between gap-4 py-4 no-underline')} data-type="box" data-size="regular">{children}</Link>}
      />}

    </>
  );
}

/** Keep the same dashboard layout while its data module is still downloading. */
export function HomeDashboardPending({ username }: { username?: string }) {
  return <HomeDashboardLayout currentUser={null} username={username} isLoading
    data={{ videos: [], courseCount: 0, ownedCourse: null, hasCourseQuestions: false, isCourseQuestionsLoading: true, isVideosLoading: true, isCoursesLoading: true, isLoading: true }}
    statistics={{ stats: { total: 0, completed: 0, pending: 0, processing: 0, indexing: 0, error: 0, uploading: 0 }, isLoading: true, error: null }} />;
}
