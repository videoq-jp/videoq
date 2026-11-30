import type { TFunction } from 'i18next';
import type { Course } from '@videoq/trpc';
import type { PreparedCourseVideo } from './course-selection-contract';
import { SharedCourseBoundary, SharedCourseLink, SharedCourseSelection, SharedCourseVideoRows, CourseSelectionStatus, CourseViewer, CourseViewerRoot, CourseViewerPlayer, CourseViewerDesktopDetails, CourseViewerTabs, CourseViewerPanel, CourseChatViewer } from './SharedCourseControls';
import { ServerSharedCourseViewerFrame, serverCourseViewerTabs } from './ServerSharedCourseViewerFrame';
import { ServerSharedCourseChat } from './ServerSharedCourseChat';
import { ServerSharedCourseLearning, ServerSharedCourseLearningContent } from './ServerSharedCourseLearning';
import { sharedCourseVideoRows } from '../server/shared-course-presentation.server';
import { ViewerHeaderView } from '../components/video/ViewerHeaderView';
import { BrandLogo } from '../components/layout/BrandLogo';
import { ChipLabel } from '../components/ui/chip-label';
import { MessageAlert } from '../components/common/MessageAlert';
import { localizedPath } from '../lib/seo';
import { sharedCourseFallbacks } from './server-shared-course-fallbacks';

/** Full original public viewer. Only IDs, titles and prepared nodes leave the Server. */
export function ServerSharedCourseView({ slug, course, initial, locale, snapshot, t }: {
  slug: string; course: Course; initial: PreparedCourseVideo; locale: 'ja' | 'en'; snapshot: string; t: TFunction;
}) {
  const videos = course.videos ?? [], scope = { slug, courseId: course.id, locale, snapshot };
  const action = localizedPath(`/share/${encodeURIComponent(slug)}/_access`, locale);
  const { loading, retry } = sharedCourseFallbacks(t), failure = <MessageAlert type="error" message={t('common.messages.connectionFailed')} />;
  const details = <ServerSharedCourseLearningContent />;
  return <SharedCourseBoundary {...scope} checking={loading} failure={failure} retry={retry}>
    <SharedCourseSelection {...scope} initial={initial} videos={videos.map(({ id, title }) => ({ id, title }))}
      action={localizedPath(`/share/${encodeURIComponent(slug)}/_selection`, locale)} loading={loading} failure={failure} retry={retry}>
      <CourseViewer><ServerSharedCourseLearning {...scope} action={action} t={t}><CourseViewerRoot template={<div data-course-viewer className="flex h-dvh flex-col overflow-hidden bg-white">
        <ViewerHeaderView title={course.name} brand={<SharedCourseLink to={localizedPath('/', locale)} className="site-header-logo text-std-20B-150"><BrandLogo /></SharedCourseLink>}>
          <ChipLabel variant="filled-1" color="blue" className="min-h-0 text-oln-14N-100">{t('videos.shared.publicBadge')}</ChipLabel>
        </ViewerHeaderView>
        <main className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(22rem,3fr)]">
          <CourseViewerPlayer template={<section className="shrink-0 lg:min-h-0 lg:overflow-y-auto"><ServerSharedCourseViewerFrame t={t} /><CourseSelectionStatus /><CourseViewerDesktopDetails>{details}</CourseViewerDesktopDetails></section>} />
          <aside className="flex min-h-0 flex-1 flex-col border-t border-solid-gray-420 pb-[env(safe-area-inset-bottom)] lg:min-h-0 lg:border-l lg:border-t-0">
            <CourseViewerTabs {...serverCourseViewerTabs(t)} /><div className="relative min-h-0 flex-1">
              <CourseViewerPanel tab="details" template={<div><div className="min-h-0 flex-1 overflow-y-auto">{details}</div></div>} />
              <CourseViewerPanel tab="videos" template={<div><p className="shrink-0 px-4 pt-3 text-dns-14N-130 text-solid-gray-600">{t('videos.courseDetail.videoCount', { count: videos.length })}</p>
                <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">{videos.length ? <SharedCourseVideoRows rows={sharedCourseVideoRows(videos, t)} /> : <p className="text-center text-solid-gray-600 py-8 text-std-17N-170">{t('videos.shared.noVideos')}</p>}</div>
              </div>} />
              <CourseViewerPanel tab="assistant" template={<div><CourseChatViewer><ServerSharedCourseChat {...scope} action={action} t={t} /></CourseChatViewer></div>} />
            </div>
          </aside>
        </main>
      </div>} /></ServerSharedCourseLearning></CourseViewer>
    </SharedCourseSelection>
  </SharedCourseBoundary>;
}

import '../index.css';
