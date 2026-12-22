import { youtubeManualRetry, youtubeRecentManualAttempts, YOUTUBE_MANUAL_RETRY_LIMIT } from '../../domain/media/youtube-retry-policy';
import { getVideoDetail } from '../../repositories/video-repository';
import { createVideoMutationRepository } from '../../persistence/factory';
import { processExternalTaskById } from '../../lib/external-tasks';
import { requireFeature } from '../../lib/deployment';

import { videoUploadService } from "../../integrations/video-upload";
import { videoManagementService } from "../../integrations/video-management";
import type { UploadRequest } from "./upload-service";
import type { YoutubeCreateRequest } from "./management-ports";
import type { Bindings } from "../../types/bindings";
import type { CreationIdempotency } from "../../persistence/contracts/creation-idempotency";

export {
  getMultipartUploadPartUrl,
  UploadSessionError,
} from "../../repositories/multipart-upload-repository";

export {
  countVideosByStatus as getUserVideoStats,
} from "../../repositories/video-repository";

export async function getUserVideo(env: Bindings, videoId: number, userId: string) {
  const video = await getVideoDetail(env, videoId, userId);
  if (!video || video.source_type !== 'youtube') return video;
  const state = await (await createVideoMutationRepository(env)).youtubeRecovery(videoId, userId);
  const now = Date.now();
  const decision = youtubeManualRetry(state, now);
  const used = youtubeRecentManualAttempts(state, now).length;
  return { ...video, youtube_recovery: {
    automatic_retry_pending: state?.automaticRetryPending ?? null,
    automatic_attempts: state?.automaticAttempts ?? 0,
    manual_attempts_remaining: Math.max(0, YOUTUBE_MANUAL_RETRY_LIMIT - used),
    manual_retry_available_at: decision.allowed ? null : now + decision.retryAfterSeconds * 1000,
  } };
}

export async function retryUserYoutubeVideo(env: Bindings, videoId: number, userId: string) {
  requireFeature(env, 'youtube');
  const video = await getVideoDetail(env, videoId, userId);
  if (!video) return { notFound: true } as const;
  if (video.source_type !== 'youtube' || video.status !== 'error') return { badState: true } as const;
  const result = await (await createVideoMutationRepository(env)).retryYoutube(videoId, userId);
  if (result.retryAfterSeconds !== undefined) return { rateLimited: result.retryAfterSeconds } as const;
  if (!result.accepted) return { badState: true } as const;
  // The outbox survives a delivery failure and scheduled maintenance retries it.
  if (result.taskId !== null) await processExternalTaskById(env, result.taskId);
  return { video: await getUserVideo(env, videoId, userId) } as const;
}

export function listUserVideos(
  env: Bindings,
  userId: string,
  query: {
    q?: string;
    status?: string;
    ordering?: string;
    tags?: number[];
  },
  limit: number,
  offset: number,
) {
  return videoManagementService(env).listUserVideos(
    userId,
    query,
    limit,
    offset,
  );
}
export function createUserYoutubeVideo(
  env: Bindings,
  userId: string,
  body: YoutubeCreateRequest,
  idempotency?: CreationIdempotency,
) {
  return videoManagementService(env).createUserYoutubeVideo(
    userId,
    body,
    idempotency,
  );
}
export function patchUserVideo(
  env: Bindings,
  videoId: number,
  userId: string,
  fields: { title?: string; description?: string; transcript?: string },
  precondition?: { expectedTranscript?: string },
) {
  return videoManagementService(env).patchUserVideo(videoId, userId, fields, precondition);
}
export function deleteUserVideo(
  env: Bindings,
  videoId: number,
  userId: string,
) {
  return videoManagementService(env).deleteUserVideo(videoId, userId);
}

// Runtime composition stays outside the upload use cases. Preserve existing callers.
export function requestPresignedUpload(
  env: Bindings,
  userId: string,
  body: UploadRequest,
  idempotency?: CreationIdempotency,
) {
  return videoUploadService(env).requestPresignedUpload(
    userId,
    body,
    idempotency,
  );
}
export function confirmVideoUpload(
  env: Bindings,
  videoId: number,
  userId: string,
) {
  return videoUploadService(env).confirmVideoUpload(videoId, userId);
}
export function finishMultipartVideoUpload(
  env: Bindings,
  videoId: number,
  userId: string,
  parts: { partNumber: number; etag: string }[],
) {
  return videoUploadService(env).finishMultipartVideoUpload(
    videoId,
    userId,
    parts,
  );
}
export function abortVideoUpload(
  env: Bindings,
  videoId: number,
  userId: string,
) {
  return videoUploadService(env).abortVideoUpload(videoId, userId);
}
