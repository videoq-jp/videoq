export type ProviderCallKind = "answer_model" | "skill_generation" | "conversation_summary" | "visual_inspection" | "query_embedding";
export type ProviderCallStatus = "completed" | "failed" | "interrupted";
export type AnswerAttemptStatus = "completed" | "failed" | "interrupted";
export type ProviderCallRecord = {
    kind: ProviderCallKind;
    model: string;
    startedAt: string;
    finishedAt: string | null;
    status: ProviderCallStatus | "started";
    usage: Record<string, unknown> | null;
};
