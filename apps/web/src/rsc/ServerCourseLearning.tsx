import type { TFunction } from 'i18next';
import { ButtonView } from '../components/ui/button-view';
import { MessageAlert } from '../components/common/MessageAlert';
import { InlineLoadingView } from '../components/common/InlineLoadingView';
import { CourseLearningDetailsView } from '../components/video/CourseLearningDetailsView';
import { CourseOverviewSlot } from './CourseSelection';
import { CourseLearning, CourseLearningTabs, CourseLearningPanel, CourseLearningQa, CourseLearningRetry } from './CourseLearning';
import { serverViewerTabs } from './server-viewer-tabs';

export function ServerCourseLearning({ subject, courseId, locale, t }: { subject: string; courseId: number; locale: 'ja' | 'en'; t: TFunction }) {
  return <CourseLearning subject={subject} courseId={courseId} locale={locale} tabs={serverViewerTabs(t, ['overview', 'qa'], t('qa.tabsLabel'))}
    loading={<InlineLoadingView label={t('qa.loading')} />} failure={<div className="space-y-3"><MessageAlert type="error" message={t('qa.loadError')} />
      <CourseLearningRetry template={<ButtonView type="button" variant="outline" size="sm">{t('chat.retry')}</ButtonView>} /></div>}>
    <CourseLearningDetailsView tabs={<CourseLearningTabs />}
      overviewPanel={<CourseLearningPanel tab="overview" template={<div className="p-4 lg:p-6"><CourseOverviewSlot /></div>} />}
      qaPanel={<CourseLearningPanel tab="qa" template={<div className="px-4 lg:px-6"><CourseLearningQa /></div>} />} />
  </CourseLearning>;
}
