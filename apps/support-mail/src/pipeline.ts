import type { TriageParams } from "./message";
import { buildMessages, modelText, noteSubject, parseTriage, renderNote, type Triage } from "./triage";
import type { Note } from "./mailgun";

export type AiRunner = (model: string, input: Record<string, unknown>) => Promise<unknown>;

export async function draftTriage(params: TriageParams, model: string, run: AiRunner): Promise<Triage> {
  const result = await run(model, {
    messages: buildMessages(params),
    max_tokens: 2048,
    temperature: 0.2,
    // Gemma's thinking adds latency without improving a bounded draft.
    chat_template_kwargs: { enable_thinking: false },
  });
  const text = modelText(result);
  if (!text.trim()) throw new Error("Empty model response");
  return parseTriage(text);
}

/** Used when the model keeps failing: the operator still learns that mail arrived. */
export function fallbackTriage(): Triage {
  return {
    category: "その他",
    summary: "AI による分類・下書きの作成に失敗しました。元のメールを直接確認してください。",
    needsCheck: [],
    draft: null,
    structured: true,
  };
}

export function buildNote(to: string, params: TriageParams, triage: Triage): Note {
  return {
    to,
    subject: noteSubject(params, triage),
    text: renderNote(params, triage),
    inReplyTo: params.messageId,
    references: params.references,
  };
}
