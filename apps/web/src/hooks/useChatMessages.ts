import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { applyChatPart, plainChatAnswer, chatAnswerText, type ChatAnswer, type ChatContentPart } from '@videoq/trpc/chat';
import { PUBLIC_DEMO_SHARE_SLUG } from '@videoq/trpc/public-demo';
import { apiClient, ApiError } from '@/lib/api';
import { sendChatAnswer } from '@/application/chat-send';
import { trackLandingEvent } from '@/lib/landingAnalytics';
import { trpc } from '@/lib/trpc';
import { invalidateAfterChatAnswer, updateAfterChatFeedback } from '@/lib/cacheInvalidation';
import { createChatProgress, updateChatProgress, type ChatProgress } from '@/lib/chatProgress';
import {
  ChatStreamController,
  type ChatStreamDoneEvent,
  type ChatStreamErrorEvent,
} from '@/lib/chatStreamController';
import {
  applyChatFeedback,
  submitChatFeedback,
  type ChatFeedbackReason,
  type ChatFeedbackValue,
} from '@/lib/chatFeedback';

export interface UserMessage {
  role: 'user';
  content: string;
}

export interface AssistantMessage {
  role: 'assistant';
  answer: ChatAnswer;
  chatLogId?: number;
  feedback?: ChatFeedbackValue;
  feedbackReason?: ChatFeedbackReason | null;
  feedbackToken?: string;
  progress?: ChatProgress;
}

export type Message = UserMessage | AssistantMessage;

/** The single source of truth for whether a question is being answered. */
type SendState =
  | { status: 'idle' }
  | { status: 'sending'; request: AbortController };
const IDLE: SendState = { status: 'idle' };

const isStreaming = (message: Message | undefined): message is AssistantMessage & { progress: ChatProgress } =>
  message?.role === 'assistant' && !!message.progress && message.progress.phase !== 'complete' && message.progress.phase !== 'error';

/**
 * Settles the answer that was streaming when its request was cancelled: an empty
 * placeholder is removed and a partial answer is marked as interrupted.
 */
function settleCancelledAnswer(messages: Message[]): Message[] {
  const last = messages.at(-1);
  if (!isStreaming(last)) return messages;
  if (last.answer.segments.length === 0 && last.answer.sources.length === 0) return messages.slice(0, -1);
  return [...messages.slice(0, -1), {
    ...last, progress: updateChatProgress(last.progress, { type: 'error', code: 'STREAM_CANCELLED', message: '' }),
  }];
}

interface UseChatMessagesOptions {
  conversationId?: string;
  initialMessages?: Message[];
  initialInput?: string;
  existingConversation?: boolean;
  visible?: boolean;
  admitted?: boolean;
  onSend?: () => void;
  onAnswer?: () => void;
  courseId?: number;
  shareToken?: string;
}

interface UseChatMessagesReturn {
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  input: string;
  setInput: (input: string) => void;
  isLoading: boolean;
  feedbackUpdatingIds: ReadonlySet<number>;
  messagesContainerRef: React.RefObject<HTMLDivElement | null>;
  handleMessagesScroll: () => void;
  handleSend: (question?: string) => Promise<void>;
  handleKeyPress: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  handleFeedback: (chatLogId: number, value: 'good' | 'bad', reason?: ChatFeedbackReason) => Promise<void>;
}

const CHAT_ERROR_KEYS: Record<string, string> = {
  CONVERSATION_NOT_FOUND: 'chat.errorConversationMissing',
  CONVERSATION_BUSY: 'chat.answerInProgress',
  OVER_QUOTA: 'chat.errorOverQuota',
  AI_ANSWERS_LIMIT_EXCEEDED: 'chat.errorAnswersLimit',
  LIMIT_EXCEEDED: 'chat.errorRateLimited',
};

export function useChatMessages({ courseId, shareToken, conversationId: providedId, initialMessages, initialInput = '', existingConversation, visible = true, admitted = true, onSend, onAnswer }: UseChatMessagesOptions): UseChatMessagesReturn {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const tRef = useRef(t);
  const [generatedId] = useState(() => crypto.randomUUID());
  const conversationId = providedId ?? generatedId;
  const resumeConversation = useRef(!!existingConversation);
  const [messages, setMessages] = useState<Message[]>(() => initialMessages?.length ? initialMessages : [
    { role: 'assistant', answer: plainChatAnswer(t('chat.assistantGreeting')) },
  ]);
  const [input, setInput] = useState(initialInput);
  // The ref answers synchronously (double-click guard, abort); state re-renders.
  // Both change only through setSendState so they cannot disagree.
  const sendStateRef = useRef<SendState>(IDLE);
  const [sendState, setSendStateValue] = useState<SendState>(IDLE);
  const setSendState = useCallback((next: SendState) => {
    sendStateRef.current = next;
    setSendStateValue(next);
  }, []);
  const readSendState = useCallback((): SendState => sendStateRef.current, []);
  const isLoading = sendState.status === 'sending';
  const feedbackInFlightRef = useRef(new Set<number>());
  const [feedbackUpdatingIds, setFeedbackUpdatingIds] = useState<ReadonlySet<number>>(new Set());
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const followLatestRef = useRef(true);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const applyDoneMetadata = useCallback((event: ChatStreamDoneEvent) => {
    setMessages((prev) => {
      const last = prev.at(-1);
      if (last?.role !== 'assistant') return prev;
      return [...prev.slice(0, -1), {
        ...last,
        chatLogId: event.chat_log_id ?? undefined,
        feedback: event.feedback ?? null,
        feedbackToken: event.feedback_token,
      }];
    });
  }, []);

  const appendAssistantParts = useCallback((parts: ChatContentPart[]) => {
    setMessages((prev) => {
      const last = prev.at(-1);
      if (!last || last.role !== 'assistant') return prev;
      const answer = { ...last.answer, segments: [...last.answer.segments] };
      for (const part of parts) {
        const segment = answer.segments[part.segmentIndex];
        if (segment && segment === last.answer.segments[part.segmentIndex]) {
          answer.segments[part.segmentIndex] = { ...segment, sourceIds: [...segment.sourceIds] };
        }
        applyChatPart(answer, part);
      }
      return [...prev.slice(0, -1), { ...last, answer }];
    });
  }, []);

  const replaceLastAssistantMessage = useCallback((content: string) => {
    setMessages((prev) => {
      if (prev.length === 0) {
        return [{ role: 'assistant', answer: plainChatAnswer(content) }];
      }

      const updated = [...prev];
      const last = updated[updated.length - 1];
      updated[updated.length - 1] = {
        role: 'assistant', answer: plainChatAnswer(content),
        ...(last.role === 'assistant' && last.progress ? { progress: updateChatProgress(last.progress, {
          type: 'error', code: 'STREAM_FAILED', message: '',
        }) } : {}),
      };
      return updated;
    });
  }, []);

  const handleStreamError = useCallback((event: ChatStreamErrorEvent) => {
    const knownError = CHAT_ERROR_KEYS[event.code];
    const errorMessage =
      knownError
        ? tRef.current(knownError)
        : import.meta.env.DEV && event.message?.trim()
          ? `${tRef.current('chat.error')} (${event.code}: ${event.message})`
          : tRef.current('chat.error');
    replaceLastAssistantMessage(errorMessage);
  }, [replaceLastAssistantMessage]);

  const streamControllerRef = useRef<ChatStreamController | null>(null);
  useEffect(() => {
    const controller = new ChatStreamController({
      flush: flushSync,
      onAppendParts: appendAssistantParts,
      onDone: applyDoneMetadata,
      onError: handleStreamError,
    });
    streamControllerRef.current = controller;
    return () => {
      const send = sendStateRef.current;
      if (send.status === 'sending') send.request.abort();
      controller.dispose();
      streamControllerRef.current = null;
    };
  }, [appendAssistantParts, applyDoneMetadata, handleStreamError]);

  const handleMessagesScroll = useCallback(() => {
    const container = messagesContainerRef.current;
    if (container) {
      followLatestRef.current = container.scrollHeight - container.scrollTop - container.clientHeight <= 48;
    }
  }, []);

  // Follow growing answers before paint, but leave readers where they scrolled.
  // Tool status changes alone must not move the conversation.
  const lastMessage = messages.at(-1);
  const lastMessageText = lastMessage?.role === 'assistant' ? chatAnswerText(lastMessage.answer) : lastMessage?.content;
  const lastMessageCitationCount = lastMessage?.role === 'assistant'
    ? lastMessage.answer.segments.reduce((count, segment) => count + segment.sourceIds.length, 0) : 0;
  const lastChatLogId = lastMessage?.role === 'assistant' ? lastMessage.chatLogId : undefined;
  useLayoutEffect(() => {
    const container = messagesContainerRef.current;
    if (container && followLatestRef.current) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages.length, lastMessageText, lastMessageCitationCount, lastChatLogId, isLoading, visible]);

  const admission = useRef(admitted);
  useLayoutEffect(() => {
    admission.current = admitted;
    const send = sendStateRef.current;
    if (!admitted && send.status === 'sending') {
      send.request.abort();
      streamControllerRef.current?.abort();
      setSendState(IDLE);
      setMessages(settleCancelledAnswer);
    }
  }, [admitted, setSendState]);

  const feedbackOwner = useRef({ active: true, courseId, shareToken, conversationId });
  const deferredFeedbackRefresh = useRef(new Map<number, () => Promise<void>>());
  useLayoutEffect(() => {
    const owner = feedbackOwner.current;
    if (owner.courseId !== courseId || owner.shareToken !== shareToken || owner.conversationId !== conversationId) {
      owner.active = false;
      feedbackOwner.current = { active: true, courseId, shareToken, conversationId };
      deferredFeedbackRefresh.current.clear();
    } else owner.active = true;
  }, [courseId, shareToken, conversationId]);
  useLayoutEffect(() => {
    const queued = deferredFeedbackRefresh.current;
    return () => { feedbackOwner.current.active = false; queued.clear(); };
  }, []);
  useEffect(() => {
    if (!admitted) return;
    const queued = [...deferredFeedbackRefresh.current.values()]; deferredFeedbackRefresh.current.clear();
    for (const refresh of queued) void refresh();
  }, [admitted]);

  const feedbackMutation = useMutation(trpc.chat.feedback.mutationOptions());

  const handleSend = useCallback(async (question?: string) => {
    const content = question ?? input;
    const streamController = streamControllerRef.current;
    if (!admission.current || !content.trim() || sendStateRef.current.status === 'sending' || !streamController) return;

    const userMessage: Message = { role: 'user', content };

    if (shareToken === PUBLIC_DEMO_SHARE_SLUG) trackLandingEvent('demo_question');
    const request = new AbortController();
    setSendState({ status: 'sending', request });
    followLatestRef.current = true;
    streamController.start();
    setMessages((prev) => [...prev, userMessage, {
      role: 'assistant', answer: { segments: [], sources: [] }, progress: createChatProgress(),
    }]);
    setInput('');

    try {
      const outcome = await sendChatAnswer(!!shareToken, {
        cancelled: () => request.signal.aborted,
        started: () => onSend?.(),
        events: () => apiClient.chatStream({
          messages: [{ role: 'user', content }],
          conversation_id: conversationId,
          resume_conversation: resumeConversation.current,
          ...(courseId ? { course_id: courseId } : {}),
          ...(shareToken ? { share_slug: shareToken } : {}),
        }, request.signal),
        present: event => {
          setMessages((prev) => {
            const last = prev.at(-1);
            if (!last || last.role !== 'assistant') return prev;
            const progress = last.progress ? updateChatProgress(last.progress, event) : undefined;
            const sources = event.type === 'source' && !last.answer.sources.some(source => source.id === event.source.id)
              ? [...last.answer.sources, event.source] : last.answer.sources;
            if (progress === last.progress && sources === last.answer.sources) return prev;
            return [...prev.slice(0, -1), { ...last, progress, answer: { ...last.answer, sources } }];
          });
        },
        stream: streamController,
        persisted: refreshAccount => {
          resumeConversation.current = true;
          onAnswer?.();
          // Persistence is complete now, even while text awaits the next paint.
          if (refreshAccount) {
            void invalidateAfterChatAnswer(queryClient, courseId);
            trackLandingEvent('first_answer');
          }
        },
      });
      switch (outcome.status) {
        case 'done':
        case 'error':
          // The stream controller has already presented the answer or its error.
          break;
        case 'cancelled':
          // Idempotent: the admission effect may already have settled it.
          setMessages(settleCancelledAnswer);
          break;
        case 'truncated':
          replaceLastAssistantMessage(tRef.current('chat.error'));
          break;
        case 'failed': {
          const { error } = outcome;
          console.error('Chat error:', error);
          replaceLastAssistantMessage(tRef.current(
            (error instanceof ApiError && error.code && CHAT_ERROR_KEYS[error.code]) || 'chat.error',
          ));
          break;
        }
        default: {
          const unhandled: never = outcome;
          throw new Error(`Unhandled chat send outcome: ${JSON.stringify(unhandled)}`);
        }
      }
    } finally {
      // Read through a call: the guard above narrowed the ref, but it changes across awaits.
      const current = readSendState();
      if (current.status === 'sending' && current.request === request) setSendState(IDLE);
    }
  }, [
    courseId,
    input,
    conversationId,
    onSend,
    onAnswer,
    queryClient,
    readSendState,
    replaceLastAssistantMessage,
    setSendState,
    shareToken,
  ]);

  const handleKeyPress = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.key === 'Process') return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  }, [handleSend]);

  const handleFeedback = useCallback(async (chatLogId: number, value: 'good' | 'bad', reason?: ChatFeedbackReason) => {
    const owner = feedbackOwner.current;
    const current = () => owner.active && feedbackOwner.current === owner;
    if (!admission.current || !current()) return;
    await submitChatFeedback({ chatLogId, selected: value, ...(reason ? { reason } : {}), messages, shareToken, courseId }, {
      pending: feedbackInFlightRef.current,
      pendingChanged: () => { if (current()) setFeedbackUpdatingIds(new Set(feedbackInFlightRef.current)); },
      send: input => feedbackMutation.mutateAsync(input),
      apply: (id, result) => { if (current()) setMessages(prev => applyChatFeedback(prev, id, result.feedback, result.reason)); },
      refresh: async (id, result) => {
        if (!current()) { await updateAfterChatFeedback(queryClient, id, result, { refetch: false }); return; }
        const refresh = async () => { if (current()) await updateAfterChatFeedback(queryClient, id, result); };
        if (admission.current) await refresh();
        else deferredFeedbackRefresh.current.set(chatLogId, refresh);
      },
      failed: error => { if (current() && admission.current) console.error('Failed to update feedback', error); },
    });
  }, [courseId, feedbackMutation, messages, queryClient, shareToken]);

  return {
    messages,
    setMessages,
    input,
    setInput,
    isLoading,
    feedbackUpdatingIds,
    messagesContainerRef,
    handleMessagesScroll,
    handleSend,
    handleKeyPress,
    handleFeedback,
  };
}
