import { useTranslation } from 'react-i18next';
import { CourseOverviewView } from './CourseOverviewView';
import { PANEL_TAB_ICONS } from './ViewerTabIcons';
import { PanelTabsView } from './PanelTabsView';

import type { PanelTab } from '../../lib/video/viewer-tabs';
export type { PanelTab } from '../../lib/video/viewer-tabs';


export function PanelTabs({ tabs, activeTab, idPrefix, onChange, label }: {
  label?: string;
  tabs: PanelTab[];
  activeTab: PanelTab;
  idPrefix: string;
  onChange: (tab: PanelTab) => void;
}) {
  const { t } = useTranslation();

  return <PanelTabsView label={label ?? t('videos.shared.tabs.label')} tabs={tabs.map(tab => {
    const Icon = PANEL_TAB_ICONS[tab];
    const isActive = tab === activeTab;
    return { id: tab, label: t(`videos.shared.tabs.${tab}`),
      icon: <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-key-900' : ''}`} aria-hidden="true" /> };
  })} activeTab={activeTab} idPrefix={idPrefix} onChange={onChange} />;
}

export function CourseOverview({ videoDescription, courseDescription }: { videoDescription?: string; courseDescription?: string }) {
  const { t } = useTranslation();
  return <CourseOverviewView videoDescription={videoDescription} courseDescription={courseDescription}
    overviewLabel={t('videos.shared.overview')} courseLabel={t('videos.shared.aboutCourse')} />;
}
