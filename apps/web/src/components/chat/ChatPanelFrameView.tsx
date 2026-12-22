import type { ReactNode } from 'react';
import { cn } from '@/lib/digital-agency/cn';
import { Heading, HeadingTitle } from '@/components/ui/heading';
import { Tabs } from '@/components/ui/tabs';
export type ChatPanelTab = 'chat' | 'history';

/** Original frame presentation with labels and access decisions supplied by its caller. */
export function ChatPanelFrameView({ title, currentConversation, historyLabel, showTitle = true, showTabs, tabsLabel, headingLevel = 'h2', inert, tabControls, className, tab = 'chat', onTabChange, children }: {
  title: string; currentConversation: string; historyLabel: string; showTitle?: boolean; showTabs: boolean; tabsLabel: string;
  tabControls?: ReactNode; inert?: boolean; headingLevel?: 'h2' | 'h3'; className?: string; tab?: ChatPanelTab; onTabChange?: (tab: ChatPanelTab) => void; children: ReactNode;
}) {
  return <div data-chat-frame inert={inert} className={cn('flex min-h-0 flex-col overflow-hidden border border-solid-gray-420 bg-white', className ?? 'h-[500px] lg:h-[600px]')}>
      {(showTitle || showTabs) && <div className="px-4 py-3 border-b border-solid-gray-200 shrink-0 flex flex-wrap items-center justify-between gap-4">
        {showTitle && <Heading size="18" className="shrink-0">
          <HeadingTitle level={headingLevel}>{title}</HeadingTitle>
        </Heading>}
        {showTabs && (tabControls ?? <Tabs variant="text" className="text-std-17N-170" label={tabsLabel} value={tab}
          disabled={!onTabChange} onChange={onTabChange}
          items={[{ id: 'chat', label: currentConversation }, { id: 'history', label: historyLabel }]} />)}
      </div>}

    {children}
  </div>;
}
