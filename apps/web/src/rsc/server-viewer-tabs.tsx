import type { TFunction } from 'i18next';
import { PanelTabsView } from '../components/video/PanelTabsView';
import { AlignLeft, List, Sparkles, MessageCircle } from '../components/video/CourseIcons';
const PANEL_TAB_ICONS = { videos: List, assistant: Sparkles, overview: AlignLeft, qa: MessageCircle, details: AlignLeft };
import type { PanelTab } from '../lib/video/viewer-tabs';
import type { PreparedViewerTabs } from './CourseViewer';

export function serverViewerTabs(t: TFunction, tabs: PanelTab[], label: string): PreparedViewerTabs {
  return Object.fromEntries(tabs.map(activeTab => [activeTab,
    PanelTabsView({ activeTab, idPrefix: '', label, tabs: tabs.map(id => {
      const Icon = PANEL_TAB_ICONS[id];
      return { id, label: t(`videos.shared.tabs.${id}`), icon: <Icon className={`h-4 w-4 shrink-0 ${activeTab === id ? 'text-key-900' : ''}`} aria-hidden="true" /> };
    }) }),
  ]));
}
