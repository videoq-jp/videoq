import { conversationStorageKey } from '../../application/conversation-selection';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { timeStringToSeconds } from '@/lib/utils/video';
import { useChatMessages } from '@/hooks/useChatMessages';
import { useChatConversations } from '@/hooks/useChatConversations';
import { useAuthSession } from '@/lib/authSession';
import type { Message } from '@/hooks/useChatMessages';
import { useChatHistory } from '@/hooks/useChatHistory';
import { ChatComposer } from '@/components/chat/ChatComposer';
import { ChatHistoryView } from '@/components/chat/ChatHistoryView';
import { ChatMessagesView } from '@/components/chat/ChatMessagesView';
import { MessageAlert } from '@/components/common/MessageAlert';
import { InlineLoading } from '@/components/common/InlineLoading';
import { Button } from '@/components/ui/button';
import { ChatPanelFrame, ChatPanelLoading, ChatLoadingContent, ChatSuggestedQuestions } from './ChatPanelFrame';

export interface ChatPanelProps {
  admitted?: boolean;
  initialInput?: string;
  initialTab?: 'chat' | 'history';
  initialSend?: { id: string; question: string };
  onInitialSendAccepted?: (id: string) => void;
  onComposerMount?: (input: HTMLInputElement | null) => void;
  courseId?: number;
  onVideoPlay?: (videoId: number, startTime: string) => void;
  shareToken?: string;
  className?: string;
  showHistory?: boolean;
  suggestedQuestions?: string[];
  /** Send a suggested question on click instead of only filling the composer. */
  sendSuggestedQuestions?: boolean;
  /** Omit the panel's own heading when a surrounding tab already names it. */
  showTitle?: boolean;
  onComposerFocus?: () => void;
}

type PanelTab = 'chat' | 'history';

export function ChatPanel(props: ChatPanelProps) {
  // Cached route transitions can reuse this component. Keep all chat state and
  // pending requests inside the course/access-route boundary, not the parent.
  const session = useAuthSession();
  if (session.isPending) return <ChatPanelLoading {...props} />;
  const identity = session.data?.user.id ?? 'visitor';
  const scope = JSON.stringify([identity, props.courseId, props.shareToken]);
  return <ChatPanelSession key={scope} {...props} storageKey={conversationStorageKey(identity, props.courseId, props.shareToken)} />;
}

function ChatPanelSession({
  courseId,
  admitted = true,
  initialInput,
  initialTab = 'chat',
  initialSend,
  onInitialSendAccepted,
  onComposerMount,
  onVideoPlay,
  shareToken,
  className,
  showHistory = true,
  suggestedQuestions,
  sendSuggestedQuestions = false,
  showTitle = true,
  storageKey,
  onComposerFocus,
}: ChatPanelProps & { storageKey: string }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<PanelTab>(showHistory ? initialTab : 'chat');

  const conversations = useChatConversations({ courseId, shareToken, storageKey, showList: false, admitted });
  const [initialDraftConversation] = useState(conversations.selected.id);

  const {
    history,
    historyLoading,
    historyError,
    exportHistoryCsv,
    isExportingHistoryCsv,
    exportHistoryCsvFailed,
  } = useChatHistory({
    courseId,
    shareToken,
    enabled: tab === 'history',
    admitted,
  });

  // Stable across stream updates so memoized message bubbles are not re-rendered (#2011).
  const navigateToVideo = useCallback((videoId: number, startTime: string) => {
    if (!admitted) return;
    if (onVideoPlay) {
      onVideoPlay(videoId, startTime);
      return;
    }

    const seconds = timeStringToSeconds(startTime);
    window.open(`/videos/${videoId}?t=${seconds}`, '_blank');
  }, [admitted, onVideoPlay]);

  return (
    <ChatPanelFrame admitted={admitted} courseId={courseId} shareToken={shareToken} showTitle={showTitle} showHistory={showHistory} className={className} tab={tab} onTabChange={admitted ? setTab : undefined}>
      {tab === 'history' && (
        <ChatHistoryView
          history={history}
          historyLoading={historyLoading}
          historyError={historyError}
          isExportingHistoryCsv={isExportingHistoryCsv}
          exportHistoryCsvFailed={exportHistoryCsvFailed}
          onExportHistoryCsv={exportHistoryCsv}
          onVideoNavigate={navigateToVideo}
        />
      )}
      <div className={tab === 'chat' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
        {conversations.restoring ? <ChatLoadingContent suggestedQuestions={suggestedQuestions} />
          : conversations.restoreError ? <div className="p-4 space-y-3">
            <MessageAlert type="error" message={t('chat.restoreConversationError')} />
            <Button onClick={() => void conversations.detail.refetch()}>{t('chat.retry')}</Button>
            <Button onClick={conversations.startNew}>{t('chat.continueChat')}</Button>
          </div> : <ActiveChat initialSend={conversations.selected.id === initialDraftConversation ? initialSend : undefined} onInitialSendAccepted={onInitialSendAccepted} onComposerMount={onComposerMount} initialInput={conversations.selected.id === initialDraftConversation ? initialInput : undefined} admitted={admitted} key={conversations.selected.id} visible={tab === 'chat'}
            courseId={courseId} shareToken={shareToken} conversationId={conversations.selected.id}
            initialMessages={conversations.messages} existingConversation={conversations.selected.restore} remoteBusy={conversations.remoteBusy}
            onSend={conversations.remember} onAnswer={conversations.refresh}
            onVideoNavigate={navigateToVideo} onComposerFocus={onComposerFocus} suggestedQuestions={suggestedQuestions} sendSuggestedQuestions={sendSuggestedQuestions}
            hasEarlier={!!conversations.detail.hasNextPage} loadingEarlier={conversations.detail.isFetchingNextPage}
            onLoadEarlier={() => conversations.detail.fetchNextPage({ throwOnError: true })}
            earlierError={conversations.detail.isFetchNextPageError} />}
      </div>
    </ChatPanelFrame>
  );
}

function ActiveChat({ initialSend, onInitialSendAccepted, onComposerMount, admitted, initialMessages, remoteBusy, visible, onVideoNavigate, suggestedQuestions, sendSuggestedQuestions, onComposerFocus,
  hasEarlier, loadingEarlier, onLoadEarlier, earlierError, ...options }: {
    initialSend?: { id: string; question: string }; onInitialSendAccepted?: (id: string) => void;
    onComposerMount?: (input: HTMLInputElement | null) => void; initialInput?: string; admitted: boolean; courseId?: number; shareToken?: string; conversationId: string; initialMessages: Message[]; existingConversation: boolean;
    remoteBusy: boolean; visible: boolean; onSend: () => void; onAnswer: () => void;
    onVideoNavigate: (videoId: number, startTime: string) => void;
    suggestedQuestions?: string[]; sendSuggestedQuestions?: boolean; onComposerFocus?: () => void;
    hasEarlier: boolean; loadingEarlier: boolean; earlierError: boolean; onLoadEarlier: () => Promise<unknown>;
  }) {
  const { t } = useTranslation();
  const [suggestionsExpanded, setSuggestionsExpanded] = useState(false);
  const suggestionsId = useId();
  const chat = useChatMessages({ ...options, initialMessages, visible, admitted });
  const { isLoading, setMessages, handleSend } = chat;
  const acceptedInitialSend = useRef<string | null>(null);
  useEffect(() => {
    if (!initialSend || !admitted || remoteBusy || acceptedInitialSend.current === initialSend.id) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active || acceptedInitialSend.current === initialSend.id) return;
      acceptedInitialSend.current = initialSend.id;
      onInitialSendAccepted?.(initialSend.id);
      void handleSend(initialSend.question);
    });
    return () => { active = false; };
  }, [initialSend, admitted, remoteBusy, onInitialSendAccepted, handleSend]);
  const olderScroll = useRef<{ height: number; top: number; count: number } | null>(null);
  const wasBusy = useRef(remoteBusy);
  const lastInitial = useRef(initialMessages);
  useEffect(() => {
    // Refetches during our own stream must not replace growing local messages.
    // Remote completion and explicitly loading older pages do update the view.
    if (!isLoading && (wasBusy.current || initialMessages.length > lastInitial.current.length)) {
      if (initialMessages.length) setMessages(initialMessages);
    }
    wasBusy.current = remoteBusy;
    lastInitial.current = initialMessages;
  }, [initialMessages, remoteBusy, isLoading, setMessages]);
  const { messages, messagesContainerRef, handleMessagesScroll } = chat;
  useLayoutEffect(() => {
    const position = olderScroll.current;
    const container = messagesContainerRef.current;
    if (position && container && messages.length > position.count) {
      container.scrollTop = position.top + container.scrollHeight - position.height;
      handleMessagesScroll();
      olderScroll.current = null;
    }
  }, [messages.length, messagesContainerRef, handleMessagesScroll]);
  const loadEarlier = () => {
    if (!admitted) return;
    const container = messagesContainerRef.current;
    if (container) olderScroll.current = { height: container.scrollHeight, top: container.scrollTop, count: messages.length };
    void onLoadEarlier().catch(() => { olderScroll.current = null; });
  };
  const busy = chat.isLoading || remoteBusy;
  const hasQuestions = chat.messages.some(message => message.role === 'user');
  if (!visible) return null;
  return <>
    {hasEarlier && <Button disabled={!admitted || loadingEarlier || busy} onClick={loadEarlier}>{t('chat.loadEarlierMessages')}</Button>}
    {earlierError && <MessageAlert className="mx-4 my-2" type="error" message={t("chat.loadEarlierError")} />}
    {remoteBusy && <InlineLoading className="px-4 py-2" message={t('chat.answerInProgress')} />}
    <ChatMessagesView messages={chat.messages} isLoading={chat.isLoading}
      feedbackUpdatingIds={chat.feedbackUpdatingIds} messagesContainerRef={chat.messagesContainerRef}
      onScroll={chat.handleMessagesScroll} onVideoNavigate={onVideoNavigate} onFeedback={chat.handleFeedback} />
    {suggestedQuestions && suggestedQuestions.length > 0 && <div className="min-h-0 shrink overflow-y-auto px-4 pb-2">
      {hasQuestions && <Button type="button" variant="text" size="xs" className="min-h-11"
        aria-expanded={suggestionsExpanded} aria-controls={suggestionsId} onClick={() => setSuggestionsExpanded(value => !value)}>
        {t(suggestionsExpanded ? 'chat.hideSuggestions' : 'chat.showSuggestions')}
      </Button>}
      <div id={suggestionsId} hidden={hasQuestions && !suggestionsExpanded}>
      <ChatSuggestedQuestions questions={suggestedQuestions} disabled={!admitted || busy} onSelect={question => {
        setSuggestionsExpanded(false);
        if (sendSuggestedQuestions) void chat.handleSend(question); else chat.setInput(question);
      }} />
    </div></div>}
    <ChatComposer inputRef={onComposerMount} disabled={!admitted} onFocus={() => { setSuggestionsExpanded(false); onComposerFocus?.(); }} input={chat.input} isLoading={busy} onInputChange={chat.setInput} onKeyDown={event => { if (!remoteBusy) chat.handleKeyPress(event); }}
      onSend={() => remoteBusy ? Promise.resolve() : chat.handleSend()} />
  </>;
}
