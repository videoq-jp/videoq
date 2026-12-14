import type { ProviderCallRecord, AnswerAttemptStatus } from '../../application/answer-cost';
export type { ProviderCallKind, ProviderCallStatus, AnswerAttemptStatus, ProviderCallRecord } from '../../application/answer-cost';
export type AnswerCostStart = {
    id: string;
    planCode: string;
    quotaSource: string;
    hasCourse: boolean;
    streamed: boolean;
};
export type AnswerCostFinish = {
    status: AnswerAttemptStatus;
    quotaConsumed: boolean;
    providerCalls: readonly ProviderCallRecord[];
};
/** Anonymous billing metadata only. Finishing is an atomic started -> terminal
 * transition; retries must never replace an already recorded outcome. */
export interface AnswerCostRepository {
    start(input: AnswerCostStart): Promise<void>;
    finish(id: string, outcome: AnswerCostFinish): Promise<void>;
}
