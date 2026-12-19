import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CourseOverview, PanelTabs, type PanelTab } from './ViewerPanels';
import { InlineLoading } from '@/components/common/InlineLoading';
import { CourseLearningDetailsView } from './CourseLearningDetailsView';
import { CourseQaPanel } from './qa/CourseQaPanel';

export function CourseLearningDetails({ courseId, shareSlug, videoId, videoTitle, videoDescription, courseDescription, onVideoPlay, loading = false, communityQa = true }: {
  courseId?: number; loading?: boolean; shareSlug?: string; videoId?: number; videoTitle?: string;
  videoDescription?: string; courseDescription?: string; onVideoPlay: (id: number, time: string) => void;
  /** Public courses (#2178) have no community Q&A: anonymous viewers must not post. */
  communityQa?: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [tab, setTab] = useState<PanelTab>('overview');
  return <CourseLearningDetailsView tabs={<PanelTabs tabs={communityQa ? ['overview', 'qa'] : ['overview']} activeTab={tab} idPrefix={id} onChange={setTab} label={t('qa.tabsLabel')} />}
    overviewPanel={<div id={`${id}-panel-overview`} role="tabpanel" aria-labelledby={`${id}-tab-overview`} hidden={tab !== 'overview'} className="p-4 lg:p-6">
      {loading ? <InlineLoading /> : videoDescription || courseDescription ? <CourseOverview videoDescription={videoDescription} courseDescription={courseDescription} /> : <p className="text-solid-gray-600">{t('qa.noOverview')}</p>}
    </div>}
    qaPanel={communityQa && <div id={`${id}-panel-qa`} role="tabpanel" aria-labelledby={`${id}-tab-qa`} hidden={tab !== 'qa'} className="px-4 lg:px-6">
      {!loading && courseId !== undefined ? <CourseQaPanel courseId={courseId} shareSlug={shareSlug} videoId={videoId} videoTitle={videoTitle} active={tab === 'qa'} onVideoPlay={onVideoPlay} /> : <InlineLoading />}
    </div>}
  />;
}
