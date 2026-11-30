import type { TFunction } from 'i18next';
import type { SharedCourseScope } from './shared-course-admission';
import { CourseOverviewSlot } from './CourseSelection';
import { SharedCourseLearning, SharedCourseLearningTabs, SharedCourseLearningPanel, SharedCourseLearningQa } from './SharedCourseLearning';
import { ButtonView } from '../components/ui/button-view';
import { MessageAlert } from '../components/common/MessageAlert';
import { InlineLoadingView } from '../components/common/InlineLoadingView';
import { CourseLearningDetailsView } from '../components/video/CourseLearningDetailsView';
import { serverViewerTabs } from './server-viewer-tabs';
export function ServerSharedCourseLearning({ t, ...props }: SharedCourseScope & { snapshot: string; action: string; t: TFunction }) {
  return <SharedCourseLearning {...props} tabs={serverViewerTabs(t, ['overview', 'qa'], t('qa.tabsLabel'))}
    loading={<InlineLoadingView label={t('qa.loading')} />} failure={<MessageAlert type="error" message={t('qa.loadError')} />}
    retry={<ButtonView type="button" variant="outline" size="sm">{t('chat.retry')}</ButtonView>}>
    <CourseLearningDetailsView tabs={<SharedCourseLearningTabs />}
      overviewPanel={<SharedCourseLearningPanel tab="overview" template={<div className="p-4 lg:p-6"><CourseOverviewSlot /></div>} />}
      qaPanel={<SharedCourseLearningPanel tab="qa" template={<div className="px-4 lg:px-6"><SharedCourseLearningQa /></div>} />} />
  </SharedCourseLearning>;
}
