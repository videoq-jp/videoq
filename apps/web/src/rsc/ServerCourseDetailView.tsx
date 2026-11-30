import type { TFunction } from 'i18next';
import type { Course } from '@videoq/trpc';
import type { PreparedCourseVideo } from './course-selection-contract';
import { CourseSelection } from './CourseSelection';
import { CourseViewer, CourseViewerRoot, CourseViewerPlayer, CourseViewerDesktopDetails, CourseViewerPanel, CourseViewerTabs } from './CourseViewer';
import { CourseChatViewer } from './CourseChatViewer';
import { ServerCourseManagement } from './ServerCourseManagement';
import { ServerCourseHeader } from './ServerCourseHeader';
import { ServerCourseExitError } from './ServerCourseExit';
import { ServerCourseViewerFrame, serverCourseViewerTabs } from './ServerCourseViewerFrame';
import { ServerCourseLearning } from './ServerCourseLearning';
import { ServerCourseVideos } from './ServerCourseVideos';
import { ServerCourseChat } from './ServerCourseChat';
import { InlineLoadingView } from '../components/common/InlineLoadingView';
import { MessageAlert } from '../components/common/MessageAlert';
import { ButtonView } from '../components/ui/button-view';

/** Full original course layout. Records and presentation factories stay on the Server. */
export function ServerCourseDetailView({ subject, course, locale, canManage, initial, snapshot, action, t }: {
  subject: string; course: Course; locale: 'ja' | 'en'; canManage: boolean; initial: PreparedCourseVideo; snapshot: string; action: string; t: TFunction;
}) {
  const scope = { subject, courseId: course.id, locale, t };
  const videos = course.videos ?? [];
  const details = <ServerCourseLearning {...scope} />;
  const tabs = serverCourseViewerTabs(t);
  return <CourseSelection subject={subject} courseId={course.id} snapshot={snapshot} action={action} initial={initial}
    videos={videos.map(({ id, title }) => ({ id, title }))} loading={<InlineLoadingView label={t('common.messages.loading')} />}
    failure={<MessageAlert type="error" message={t('common.messages.connectionFailed')} />} retry={<ButtonView type="button" variant="outline" size="sm">{t('chat.retry')}</ButtonView>}>
    <CourseViewer><ServerCourseManagement {...scope} canManage={canManage} name={course.name}>
      <CourseViewerRoot template={<div data-course-viewer className="flex h-dvh flex-col overflow-hidden bg-white">
        <ServerCourseHeader name={course.name} locale={locale} canManage={canManage} t={t} /><ServerCourseExitError t={t} />
        <main className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(22rem,3fr)]">
          <CourseViewerPlayer template={<div className="shrink-0 lg:min-h-0 lg:overflow-y-auto"><ServerCourseViewerFrame t={t} /><CourseViewerDesktopDetails>{details}</CourseViewerDesktopDetails></div>} />
          <aside className="flex min-h-0 flex-1 flex-col border-t border-solid-gray-420 pb-[env(safe-area-inset-bottom)] lg:min-h-0 lg:border-l lg:border-t-0">
            <CourseViewerTabs {...tabs} /><div className="relative min-h-0 flex-1">
              <CourseViewerPanel tab="details" template={<div><div className="min-h-0 flex-1 overflow-y-auto">{details}</div></div>} />
              <CourseViewerPanel tab="videos" template={<div><ServerCourseVideos {...scope} canManage={canManage} videos={videos} /></div>} />
              <CourseViewerPanel tab="assistant" template={<div><CourseChatViewer><ServerCourseChat {...scope} canManage={canManage} /></CourseChatViewer></div>} />
            </div>
          </aside>
        </main>
      </div>} />
    </ServerCourseManagement></CourseViewer>
  </CourseSelection>;
}
