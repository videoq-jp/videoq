import { memo } from 'react';
import { ChatAssistantBubbleView } from './ChatAssistantBubbleView';
import type { ChatFeedbackReason } from '@/lib/chatFeedback';
import { chatAnswerText } from '@videoq/trpc/chat';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Message } from '@/hooks/useChatMessages';
import { MessageBody } from '@/components/chat/MessageBody';
import { TypingIndicator } from '@/components/chat/TypingIndicator';
import { ChatProgressView } from '@/components/chat/ChatProgressView';
import { Button } from '@/components/ui/button';
import { CHAT_FEEDBACK_REASONS } from '@/lib/chatFeedback';

interface ChatMessageBubbleProps {
  message: Message;
  /** True while this bubble is the one waiting on the in-flight response. */
  isAwaitingResponse?: boolean;
  isFeedbackUpdating: boolean;
  onVideoNavigate: (videoId: number, startTime: string) => void;
  onFeedback: (chatLogId: number, value: 'good' | 'bad', reason?: ChatFeedbackReason) => Promise<unknown>;
}

// Settled messages keep their object identity while the last one streams, so memo
// skips re-rendering (and re-parsing) the rest of the conversation (#2011).
export const ChatMessageBubble = memo(function ChatMessageBubble({
  message,
  isAwaitingResponse = false,
  isFeedbackUpdating,
  onVideoNavigate,
  onFeedback,
}: ChatMessageBubbleProps) {
  const { t } = useTranslation();

  if (message.role === 'user') {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="max-w-[90%] [overflow-wrap:anywhere] border border-solid-gray-420 bg-solid-gray-50 px-4 py-3 text-std-17N-170 text-solid-gray-800">
          {message.content}
        </div>
      </div>
    );
  }

  return (
    <ChatAssistantBubbleView label={t('chat.answerLabel')}>
        {message.progress && (
          <ChatProgressView
            progress={message.progress}
            waitingForAnswer={isAwaitingResponse && chatAnswerText(message.answer).trim() === ''}
          />
        )}
        {isAwaitingResponse && chatAnswerText(message.answer) === '' && !message.progress ? (
          <TypingIndicator />
        ) : (
          <MessageBody
            answer={message.answer}
            onVideoNavigate={onVideoNavigate}
          />
        )}
        {message.chatLogId && (
          <div className="flex items-center gap-2 pt-2">
            <span className="text-dns-14N-130 text-solid-gray-600">
              {message.feedback ? t('chat.feedbackThanks') : t('chat.feedbackPrompt')}
            </span>
            <Button
              type="button"
              variant="text"
              size="xs"
              disabled={isFeedbackUpdating}
              onClick={() => { void onFeedback(message.chatLogId!, 'good'); }}
              className={`h-11 w-11 min-w-0 p-2 ${
                message.feedback === 'good' ? 'text-key-900' : 'text-solid-gray-420'
              }`}
              aria-label={t('chat.feedbackGood')}
              aria-pressed={message.feedback === 'good'}
            >
              <ThumbsUp className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="text"
              size="xs"
              disabled={isFeedbackUpdating}
              onClick={() => { void onFeedback(message.chatLogId!, 'bad'); }}
              className={`h-11 w-11 min-w-0 p-2 ${
                message.feedback === 'bad' ? 'text-error-1' : 'text-solid-gray-420'
              }`}
              aria-label={t('chat.feedbackBad')}
              aria-pressed={message.feedback === 'bad'}
            >
              <ThumbsDown className="h-4 w-4" />
            </Button>
          </div>
        )}
        {message.chatLogId && message.feedback === 'bad' && (
          <div role="group" aria-label={t('chat.feedbackReasonLabel')} className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-dns-14N-130 text-solid-gray-600">{t('chat.feedbackReasonLabel')}</span>
            {CHAT_FEEDBACK_REASONS.map(reason => (
              <Button
                key={reason}
                type="button"
                variant="outline"
                size="xs"
                disabled={isFeedbackUpdating}
                aria-pressed={message.feedbackReason === reason}
                onClick={() => { void onFeedback(message.chatLogId!, 'bad', reason); }}
                className={message.feedbackReason === reason ? 'bg-key-200' : ''}
              >
                {t(`chat.feedbackReasons.${reason}`)}
              </Button>
            ))}
          </div>
        )}
    </ChatAssistantBubbleView>
  );
});
