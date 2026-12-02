import { useId, useRef, useState } from 'react';
import { useViewerViewport } from './useViewerViewport';
import type { PanelTab } from '../lib/video/viewer-tabs';

/** Shared course-viewer behavior; presentation remains in the original views. */
export function useCourseViewerLayout(isMobile: boolean) {
  const viewportHeight = useViewerViewport();
  const [playerExpanded, setPlayerExpanded] = useState(true);
  const [requestedTab, setPanelTab] = useState<PanelTab>('assistant');
  const panelId = useId();
  const pageRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const panelTabs: PanelTab[] = isMobile ? ['assistant', 'videos', 'details'] : ['videos', 'assistant'];
  const activeTab = panelTabs.includes(requestedTab) ? requestedTab : 'assistant';
  const panelProps = (tab: PanelTab) => ({
    id: `${panelId}-panel-${tab}`,
    role: 'tabpanel',
    'aria-labelledby': `${panelId}-tab-${tab}`,
    className: `absolute inset-0 flex min-h-0 flex-col ${activeTab === tab ? '' : 'invisible'}`,
  });
  const revealPlayer = () => {
    setPlayerExpanded(true);
    if (pageRef.current) pageRef.current.scrollTop = 0;
    if (playerRef.current) playerRef.current.scrollTop = 0;
  };
  const onComposerFocus = () => { if (isMobile) setPlayerExpanded(false); };
  return { isMobile, viewportHeight, playerExpanded, setPlayerExpanded, panelId, pageRef, playerRef, panelTabs, activeTab, setPanelTab, panelProps, revealPlayer, onComposerFocus };
}
