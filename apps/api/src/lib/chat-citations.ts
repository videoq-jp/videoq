import { chatSourceSchema, modelAnswerSchema } from "@videoq/trpc/chat";
import type { ChatAnswer, ChatSource } from "@videoq/domain/chat";
import { normalizeAnswerTexts } from "../domain/conversation/answer-normalization";
import { validateAnswerCitations } from "../domain/conversation/citation-policy";
import { z } from "zod";

/** Refresh after every evidence acquisition; the identity ledger is not an allowlist. */
export function answerSchemaForSources(sources: readonly ChatSource[]) {
  const ids = sources.map(source => source.id);
  const sourceIds = ids.length
    ? z.array(z.literal(ids as [number, ...number[]]))
    : z.array(z.number()).max(0);
  return modelAnswerSchema.extend({
    segments: modelAnswerSchema.shape.segments.element.extend({
      sourceIds: sourceIds.describe(modelAnswerSchema.shape.segments.element.shape.sourceIds.description ?? ""),
    }).array().min(1).describe(modelAnswerSchema.shape.segments.description ?? ""),
  });
}

/** Decode transport values and log counts only; source metadata never enters logs. */
export function validateChatAnswer(value: unknown, sources: readonly ChatSource[]): ChatAnswer {
  const answer = modelAnswerSchema.parse(value);
  const texts = normalizeAnswerTexts(answer.segments.map(segment => segment.text));
  answer.segments = answer.segments.map((segment, index) => ({ ...segment, text: texts[index] }));
  return validateAnswerCitations(answer, sources, {
    validateSource: source => { chatSourceSchema.parse(source); },
    onRejected: rejected => console.warn(JSON.stringify({ event: "chat_citations_rejected", ...rejected })),
  });
}
