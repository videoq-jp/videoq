import { CHAT_FEEDBACK_REASONS, type ChatBadReasonCounts } from "./feedback-reason";

type ReasonRow = { bad: number } & Record<(typeof CHAT_FEEDBACK_REASONS)[number], number>;

/** Sums per-reason counts; bad ratings without a reason are "unspecified". */
export function badReasonCounts(rows: readonly ReasonRow[]): ChatBadReasonCounts {
  const sum = (key: keyof ReasonRow) => rows.reduce((total, row) => total + Number(row[key] ?? 0), 0);
  const counts = Object.fromEntries(CHAT_FEEDBACK_REASONS.map(reason => [reason, sum(reason)])) as Record<(typeof CHAT_FEEDBACK_REASONS)[number], number>;
  const specified = CHAT_FEEDBACK_REASONS.reduce((total, reason) => total + counts[reason], 0);
  return { ...counts, unspecified: Math.max(0, sum("bad") - specified) };
}
