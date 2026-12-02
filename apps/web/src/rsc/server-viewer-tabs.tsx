import { cloneElement, type ReactElement, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { PanelTabsView } from '../components/video/PanelTabsView';
import { AlignLeft, List, Sparkles, MessageCircle } from '../components/video/CourseIcons';
const PANEL_TAB_ICONS = { videos: List, assistant: Sparkles, overview: AlignLeft, qa: MessageCircle, details: AlignLeft };
import type { PanelTab } from '../lib/video/viewer-tabs';
import type { PreparedViewerTabs } from './CourseViewer';

const buttons = new WeakMap<TFunction, Map<string, ReactNode>>();
export function serverViewerTabs(t: TFunction, tabs: PanelTab[], label: string): PreparedViewerTabs {
  let cache = buttons.get(t); if (!cache) { cache = new Map(); buttons.set(t, cache); }
  return Object.fromEntries(tabs.map(activeTab => {
    const prepared = tabs.map(id => {
      const key = `${id}:${activeTab === id}`;
      if (!cache.has(key)) {
        const Icon = PANEL_TAB_ICONS[id];
        const list = PanelTabsView({ activeTab, idPrefix: '', label, tabs: [{ id, label: t(`videos.shared.tabs.${id}`),
          icon: <Icon className={`h-4 w-4 shrink-0 ${activeTab === id ? 'text-key-900' : ''}`} aria-hidden="true" /> }] });
        cache.set(key, (list as ReactElement<{ children: ReactNode[] }>).props.children[0]);
      }
      return cache.get(key);
    });
    return [activeTab, cloneElement(PanelTabsView({ activeTab, idPrefix: '', label, tabs: [] }), { children: prepared })];
  }));
}
