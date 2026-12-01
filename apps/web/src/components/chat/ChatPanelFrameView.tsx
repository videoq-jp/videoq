import type { ReactNode } from 'react';
import { cn } from '@/lib/digital-agency/cn';
import { Heading, HeadingTitle } from '@/components/ui/heading';
export type ChatPanelTab = 'chat' | 'history';

/** Original frame presentation with labels and access decisions supplied by its caller. */
export function ChatPanelFrameView({ title, currentConversation, historyLabel, showTitle = true, showTabs, headingLevel = 'h2', inert, tabControls, className, tab = 'chat', onTabChange, children }: {
  title: string; currentConversation: string; historyLabel: string; showTitle?: boolean; showTabs: boolean;
  tabControls?: ReactNode; inert?: boolean; headingLevel?: 'h2' | 'h3'; className?: string; tab?: ChatPanelTab; onTabChange?: (tab: ChatPanelTab) => void; children: ReactNode;
}) {
  return <div data-chat-frame inert={inert} className={cn('flex min-h-0 flex-col overflow-hidden border border-solid-gray-420 bg-white', className ?? 'h-[500px] lg:h-[600px]')}>
      {(showTitle || showTabs) && <div className="px-4 py-3 border-b border-solid-gray-200 shrink-0 flex flex-wrap items-center justify-between gap-4">
        {showTitle && <Heading size="18" className="shrink-0">
          <HeadingTitle level={headingLevel}>{title}</HeadingTitle>
        </Heading>}
        {showTabs && <div className="flex w-full flex-wrap gap-4 text-std-17N-170">
          {tabControls ?? <>
          <button type="button" disabled={!onTabChange} onClick={() => onTabChange?.('chat')} aria-pressed={tab === 'chat'}
            className={cn('app-focus min-h-11 rounded-4 px-2 text-oln-16N-100 hover:underline disabled:text-solid-gray-300 disabled:no-underline', tab === 'chat' ? 'font-bold text-key-900 underline underline-offset-4' : 'text-solid-gray-600')}>
            {currentConversation}
          </button>
          <button type="button" disabled={!onTabChange} onClick={() => onTabChange?.('history')} aria-pressed={tab === 'history'}
            className={cn('app-focus min-h-11 rounded-4 px-2 text-oln-16N-100 hover:underline disabled:text-solid-gray-300 disabled:no-underline', tab === 'history' ? 'font-bold text-key-900 underline underline-offset-4' : 'text-solid-gray-600')}>
            {historyLabel}
          </button></>}
        </div>}
      </div>}

    {children}
  </div>;
}
