import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import type { SharedCourseScope } from './shared-course-admission';
import { CourseOverviewSlot } from './SharedCourseControls';
import { SharedCourseLearning, SharedCourseLearningTabs, SharedCourseLearningPanel, SharedCourseLearningQa } from './SharedCourseControls';
import { sharedCourseFallbacks } from './server-shared-course-fallbacks';
import { MessageAlert } from '../components/common/MessageAlert';
import { CourseLearningDetailsView } from '../components/video/CourseLearningDetailsView';
import { serverViewerTabs } from './server-viewer-tabs';
export function ServerSharedCourseLearning({ t, children, ...props }: SharedCourseScope & { snapshot: string; action: string; t: TFunction; children?: ReactNode }) {
  return <SharedCourseLearning {...props} tabs={serverViewerTabs(t, ['overview', 'qa'], t('qa.tabsLabel'))}
    loading={sharedCourseFallbacks(t).qaLoading} failure={<MessageAlert type="error" message={t('qa.loadError')} />}
    retry={sharedCourseFallbacks(t).retry}>
    {children ?? <ServerSharedCourseLearningContent />}
  </SharedCourseLearning>;
}
export function ServerSharedCourseLearningContent() {
  return <CourseLearningDetailsView tabs={<SharedCourseLearningTabs />}
      overviewPanel={<SharedCourseLearningPanel tab="overview" template={<div className="p-4 lg:p-6"><CourseOverviewSlot /></div>} />}
      qaPanel={<SharedCourseLearningPanel tab="qa" template={<div className="px-4 lg:px-6"><SharedCourseLearningQa /></div>} />} />;
}
