import type { ReactNode } from 'react';
import { canReadCourseHistory } from '@/application/course-access';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { InlineLoading } from '@/components/common/InlineLoading';
import { ChatComposer } from './ChatComposer';
import { ChatPanelFrameView } from './ChatPanelFrameView';
import type { ChatPanelProps } from './ChatPanel';
type PanelTab = 'chat' | 'history';

export function ChatPanelFrame({ courseId, shareToken, showTitle = true, showHistory = true, className, admitted = true, tab = 'chat', onTabChange, children }: ChatPanelProps & {
  tab?: PanelTab; onTabChange?: (tab: PanelTab) => void; children: ReactNode;
}) {
  const { t } = useTranslation();
  const showTabs = canReadCourseHistory(courseId, shareToken) && showHistory;
  return <ChatPanelFrameView title={t('chat.title')} currentConversation={t('chat.currentConversation')} historyLabel={t('chat.history')} tabsLabel={t('chat.tabsLabel')}
    inert={!admitted || undefined} showTitle={showTitle} showTabs={showTabs} headingLevel={shareToken ? 'h3' : 'h2'} className={className} tab={tab} onTabChange={onTabChange}>
    {children}
  </ChatPanelFrameView>;
}

export function ChatLoadingContent({ suggestedQuestions }: { suggestedQuestions?: string[] }) {
  const { t } = useTranslation();
  return <>
    <div className="flex min-h-0 flex-1 items-center justify-center p-4" aria-busy="true">
      <InlineLoading message={t('chat.restoringConversation')} />
    </div>
    {!!suggestedQuestions?.length && <div className="min-h-0 shrink overflow-y-auto px-4 pb-2"><ChatSuggestedQuestions questions={suggestedQuestions} disabled /></div>}
    <ChatComposer input="" isLoading={false} disabled onInputChange={() => {}} onKeyDown={() => {}} onSend={async () => {}} />
  </>;
}

/** Render the real frame and composer before identity or conversation data arrives. */
export function ChatPanelLoading(props: ChatPanelProps) {
  return <ChatPanelFrame {...props}><ChatLoadingContent suggestedQuestions={props.suggestedQuestions} /></ChatPanelFrame>;
}

export function ChatSuggestedQuestions({ questions, disabled, onSelect }: {
  questions: string[]; disabled: boolean; onSelect?: (question: string) => void;
}) {
  const { t } = useTranslation();
  return <div tabIndex={0} className="app-focus flex max-h-[20dvh] gap-2 overflow-x-auto sm:flex-wrap sm:overflow-y-auto" role="group" aria-label={t('chat.suggestedQuestions')}>
    {questions.map(question => <Button key={question} type="button" variant="outline" size="sm" disabled={disabled}
      className="h-auto min-h-11 max-w-[85%] shrink-0 whitespace-normal py-2 text-left text-std-16B-170 sm:max-w-full sm:shrink"
      onClick={() => onSelect?.(question)}>{question}</Button>)}
  </div>;
}
