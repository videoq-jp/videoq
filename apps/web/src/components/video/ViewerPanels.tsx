import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CourseOverviewView } from './CourseOverviewView';
import { AlignLeft, List, Sparkles, MessageCircle } from 'lucide-react';
import { PanelTabsView } from './PanelTabsView';

export type PanelTab = 'videos' | 'assistant' | 'overview' | 'qa' | 'details';

const PANEL_TAB_ICONS: Record<PanelTab, typeof List> = { videos: List, assistant: Sparkles, overview: AlignLeft, qa: MessageCircle, details: AlignLeft };

export function PanelTabs({ tabs, activeTab, idPrefix, onChange, label }: {
  label?: string;
  tabs: PanelTab[];
  activeTab: PanelTab;
  idPrefix: string;
  onChange: (tab: PanelTab) => void;
}) {
  const { t } = useTranslation();

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = tabs.indexOf(activeTab);
    const next = {
      ArrowRight: tabs[(index + 1) % tabs.length],
      ArrowLeft: tabs[(index - 1 + tabs.length) % tabs.length],
      Home: tabs[0],
      End: tabs[tabs.length - 1],
    }[event.key];
    if (!next) return;
    event.preventDefault();
    onChange(next);
    document.getElementById(`${idPrefix}-tab-${next}`)?.focus();
  };

  return <PanelTabsView label={label ?? t('videos.shared.tabs.label')} tabs={tabs.map(tab => {
    const Icon = PANEL_TAB_ICONS[tab];
    const isActive = tab === activeTab;
    return { id: tab, label: t(`videos.shared.tabs.${tab}`),
      icon: <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-key-900' : ''}`} aria-hidden="true" /> };
  })} activeTab={activeTab} idPrefix={idPrefix} onChange={onChange} onKeyDown={handleKeyDown} />;
}

export function CourseOverview({ videoDescription, courseDescription }: { videoDescription?: string; courseDescription?: string }) {
  const { t } = useTranslation();
  return <CourseOverviewView videoDescription={videoDescription} courseDescription={courseDescription}
    overviewLabel={t('videos.shared.overview')} courseLabel={t('videos.shared.aboutCourse')} />;
}
