import { PUBLIC_COURSE_DAILY_ANSWER_CAP, PUBLIC_COURSES_GLOBAL_DAILY_ANSWER_CAP } from "@videoq/domain/public-course";
import { stoppedFeatures } from "../lib/feature-kill-switch";
import { enforceThrottles } from "../lib/rate-limit";
import { createPublicCourseRepository } from "../persistence/factory";
import { VideoSelectionError } from "../lib/video-selection-error";
import {
  getCourseWithMembers,
  createChatLog,
} from "../repositories/chat-repository";
import {
  releaseAiAnswerReservation,
  reserveAiAnswerUsage,
  type AiAnswerReservation,
} from "../repositories/quota-repository";
import { LlmConfigurationError } from "../lib/openai";
import {
  AnswerCostLedger,
  startAnswerCostLedger,
  finishAnswerCostLedger,
  type AnswerAttemptStatus,
} from "../lib/answer-cost-ledger";
import {
  runChatRag,
  streamChatRag,
  ConversationCommitError,
} from "../features/chat/conversation-execution";
import {
  ConversationBusyError,
  ConversationNotFoundError,
} from "../repositories/conversation-repository";
import { createChatFeedbackToken } from "../lib/chat-feedback-token";
import type { Bindings } from "../types/bindings";
import { checkedLtiSubject } from "../shared/lti-identity";

import { createChatGenerationService } from "../features/chat/generation-service";
import type { ChatFailure } from "../features/chat/generation-ports";

const toFailure = (e: unknown): ChatFailure => {
  if (e instanceof ConversationNotFoundError) {
    return {
      streamCode: "CONVERSATION_NOT_FOUND",
      kind: "missing",
      code: "CONVERSATION_NOT_FOUND",
      message: e.message,
    };
  }
  if (e instanceof ConversationBusyError) {
    return {
      streamCode: "CONVERSATION_BUSY",
      kind: "invalid",
      code: "CONVERSATION_BUSY",
      message: e.message,
    };
  }
  if (e instanceof VideoSelectionError) {
    return { kind: "invalid", streamCode: "VALIDATION_ERROR", code: "VALIDATION_ERROR", message: e.message };
  }
  if (e instanceof LlmConfigurationError) {
    return {
      kind: "invalid",
      streamCode: "LLM_CONFIGURATION_ERROR",
      code: "VALIDATION_ERROR",
      message: e.message,
    };
  }
  return {
    kind: "internal",
    streamCode: "LLM_PROVIDER_ERROR",
    code: "INTERNAL_ERROR",
    message: "An internal server error occurred.",
  };
};

async function releaseReservedUsage(
  env: Bindings,
  reservation: AiAnswerReservation,
): Promise<void> {
  // Public-course answers never charged the owner, so there is nothing to return (#2177).
  if (reservation.quotaSource === PUBLIC_QUOTA_SOURCE) return;
  try {
    await releaseAiAnswerReservation(env, reservation);
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "ai_answer_quota_release_failed",
        errorType: error instanceof Error ? error.name : "unknown",
      }),
    );
  }
}

async function finishCostLedger(
  env: Bindings,
  ledger: AnswerCostLedger,
  status: AnswerAttemptStatus,
  quotaConsumed: boolean,
): Promise<void> {
  try {
    await finishAnswerCostLedger(env, ledger, { status, quotaConsumed });
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "ai_answer_cost_ledger_finish_failed",
        attemptId: ledger.id,
        errorType: error instanceof Error ? error.name : "unknown",
      }),
    );
  }
}

async function startCostLedger(
  env: Bindings,
  reservation: AiAnswerReservation,
  hasCourse: boolean,
  streamed: boolean,
) {
  const ledger = new AnswerCostLedger();
  try {
    await startAnswerCostLedger(env, ledger, {
      planCode: reservation.planCode,
      quotaSource: reservation.quotaSource,
      hasCourse,
      streamed,
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "ai_answer_cost_ledger_start_failed",
        attemptId: ledger.id,
        errorType: error instanceof Error ? error.name : "unknown",
      }),
    );
  }
  return ledger;
}

export const PUBLIC_QUOTA_SOURCE = "public";

/**
 * Daily caps for public-course answers (#2177): per course (`daily_answer_cap` or the default)
 * and operator-wide (`PUBLIC_COURSES_DAILY_ANSWER_LIMIT` or the default). Both are sliding
 * 24-hour windows in the rate limiter; a refused check refunds the one that passed.
 */
async function reservePublicAnswer(env: Bindings, courseId: number, ownerUserId: string) {
  if (stoppedFeatures(env).has("public_chat")) return { paused: true as const };
  const cap = await (await createPublicCourseRepository(env)).answerCap(courseId);
  // Unpublished between access and reservation: refuse as the course limit rather than charge anyone.
  if (cap === undefined) return { exceeded: "course" as const };
  if (await enforceThrottles(env, [{ scope: "chat_public_course_daily", ident: String(courseId), limit: cap ?? PUBLIC_COURSE_DAILY_ANSWER_CAP }])) {
    return { exceeded: "course" as const };
  }
  const configured = Number.parseInt(env.PUBLIC_COURSES_DAILY_ANSWER_LIMIT ?? "", 10);
  const globalCap = Number.isSafeInteger(configured) && configured >= 0 ? configured : PUBLIC_COURSES_GLOBAL_DAILY_ANSWER_CAP;
  if (await enforceThrottles(env, [{ scope: "chat_public_global_daily", ident: "all", limit: globalCap }])) {
    return { exceeded: "global" as const };
  }
  return { reservation: { userId: ownerUserId, usagePeriodStart: "", planCode: "public", quotaSource: PUBLIC_QUOTA_SOURCE } };
}

export function chatGenerationService(env: Bindings) {
  return createChatGenerationService<AnswerCostLedger, AbortSignal>({
    context: (input) => getCourseWithMembers(env, input),
    checkedLtiSubject,
    reserve: (userId) => reserveAiAnswerUsage(env, userId),
    reservePublic: (courseId, ownerUserId) => reservePublicAnswer(env, courseId, ownerUserId),
    release: (reservation) => releaseReservedUsage(env, reservation),
    createLog: (input) => createChatLog(env, input),
    startCost: (reservation, hasCourse, streamed) =>
      startCostLedger(env, reservation, hasCourse, streamed),
    finishCost: (ledger, status, consumed) =>
      finishCostLedger(env, ledger, status, consumed),
    run: (params, conversation) => runChatRag(env, params, conversation),
    stream: (params, conversation, signal) =>
      streamChatRag(env, params, conversation, signal),
    isCommittedFailure: (error) => error instanceof ConversationCommitError,
    classifyFailure: toFailure,
    feedbackToken: (id, slug) => createChatFeedbackToken(env, id, slug),
  });
}
