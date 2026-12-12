import type { YoutubeRetryBudget } from '../../domain/media/youtube-retry-policy';
export type YoutubeRecoveryState = YoutubeRetryBudget & { automaticAttempts: number; automaticRetryPending: boolean };
import type { VideoDetailRow } from "./video-read-repository";
import type { VideoDeletionOptions } from '../../domain/media/video-mutation';
export { validateVideoDeletionOptions, type VideoDeletionOptions } from '../../domain/media/video-mutation';
export type VideoDeletion = { deleted: false; cleanupTaskId: null } | { deleted: true; cleanupTaskId: number | null };
export type VideoUpdatePrecondition = { expectedTranscript?: string };
export interface VideoMutationRepository {
  youtubeRecovery(videoId: number, userId: string): Promise<YoutubeRecoveryState | null>;
  retryYoutube(videoId: number, userId: string): Promise<{ accepted: boolean; taskId: number | null; retryAfterSeconds?: number }>;
  /**
   * `expectedTranscript` makes the write conditional: when the stored transcript differs
   * (an edit was based on stale text), nothing is written and `{ conflict: true }` is returned.
   */
  update(videoId: number, userId: string, fields: { title?: string; description?: string; transcript?: string }, precondition?: VideoUpdatePrecondition):
    Promise<{ notFound: true } | { conflict: true } | { row: VideoDetailRow; reindexTaskId: number | null }>;
  delete(videoId: number, userId: string, options?: VideoDeletionOptions): Promise<VideoDeletion>;
}
