/** Why a learner rated an answer "bad". Optional: a bad rating without a reason is still saved. */
export const CHAT_FEEDBACK_REASONS = ["wrong_evidence", "not_answered", "incorrect", "other"] as const;
export type ChatFeedbackReason = (typeof CHAT_FEEDBACK_REASONS)[number];
export type ChatBadReasonCounts = Record<ChatFeedbackReason | "unspecified", number>;

export const isChatFeedbackReason = (value: unknown): value is ChatFeedbackReason =>
  typeof value === "string" && (CHAT_FEEDBACK_REASONS as readonly string[]).includes(value);

/** A reason belongs only to a bad rating; any other write clears it. */
export const storedFeedbackReason = (feedback: "good" | "bad" | null, reason: ChatFeedbackReason | null | undefined) =>
  feedback === "bad" ? reason ?? null : null;
