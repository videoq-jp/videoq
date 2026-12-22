export type ChatFeedbackValue = 'good' | 'bad' | null;
export const CHAT_FEEDBACK_REASONS = ['wrong_evidence', 'not_answered', 'incorrect', 'other'] as const;
export type ChatFeedbackReason = (typeof CHAT_FEEDBACK_REASONS)[number];

interface FeedbackMessage {
  chatLogId?: number;
  feedback?: ChatFeedbackValue;
  feedbackReason?: ChatFeedbackReason | null;
}

export function getNextChatFeedback(
  currentFeedback: ChatFeedbackValue | undefined,
  selectedFeedback: Exclude<ChatFeedbackValue, null>,
): ChatFeedbackValue {
  return currentFeedback === selectedFeedback ? null : selectedFeedback;
}

/** Only answers carry feedback; other messages (e.g. the user's question) have no `chatLogId`. */
const answersLog = (message: object, chatLogId: number): message is IssuedFeedbackMessage =>
  'chatLogId' in message && message.chatLogId === chatLogId;

export function applyChatFeedback<T extends object>(
  messages: T[],
  chatLogId: number,
  feedback: ChatFeedbackValue,
  feedbackReason: ChatFeedbackReason | null = null,
): T[] {
  return messages.map((message) =>
    answersLog(message, chatLogId)
      ? { ...message, feedback, feedbackReason }
      : message,
  );
}

interface IssuedFeedbackMessage extends FeedbackMessage {
  feedbackToken?: string;
}

export interface FeedbackSubmission {
  chatLogId: number;
  feedback: ChatFeedbackValue;
  reason?: ChatFeedbackReason;
  shareSlug?: string;
  feedbackToken?: string;
}

export interface FeedbackDependencies<Result extends { feedback: ChatFeedbackValue }> {
  pending: Set<number>;
  pendingChanged(): void;
  send(input: FeedbackSubmission): Promise<Result>;
  apply(chatLogId: number, result: Result): void;
  refresh(courseId: number, result: Result): Promise<void>;
  failed(error: unknown): void;
}

/** Admit issued answers, serialize per-answer writes and apply only saved feedback. */
export async function submitChatFeedback<Result extends { feedback: ChatFeedbackValue }>(
  input: {
    chatLogId: number;
    selected: Exclude<ChatFeedbackValue, null>;
    /** Choosing a reason keeps the answer rated bad instead of toggling it off. */
    reason?: ChatFeedbackReason;
    messages: readonly object[];
    shareToken?: string;
    courseId?: number;
  },
  deps: FeedbackDependencies<Result>,
): Promise<void> {
  const { chatLogId, shareToken, courseId } = input;
  if (deps.pending.has(chatLogId)) return;
  const target = input.messages.find((message): message is IssuedFeedbackMessage => answersLog(message, chatLogId));
  if (!target || (shareToken && !target.feedbackToken)) return;
  const feedback = input.reason && input.selected === 'bad' ? 'bad' : getNextChatFeedback(target.feedback, input.selected);
  deps.pending.add(chatLogId);
  deps.pendingChanged();
  try {
    const result = await deps.send({
      chatLogId, feedback, ...(input.reason && feedback === 'bad' ? { reason: input.reason } : {}), shareSlug: shareToken,
      feedbackToken: shareToken ? target.feedbackToken : undefined,
    });
    deps.apply(chatLogId, result);
    if (courseId && !shareToken) await deps.refresh(courseId, result);
  } catch (error) {
    deps.failed(error);
  } finally {
    deps.pending.delete(chatLogId);
    deps.pendingChanged();
  }
}

/** Rated share of answers, as a whole percent; null when there are no answers. */
export function feedbackRatePercent(data: { good: number; bad: number; none: number }): number | null {
  const total = data.good + data.bad + data.none;
  return total ? Math.round((data.good + data.bad) * 100 / total) : null;
}
