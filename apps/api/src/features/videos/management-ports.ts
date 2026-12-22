import type { YoutubeDescriptionImportStatus } from '../../domain/media/youtube-description';
import type { CreationIdempotency } from "../../persistence/contracts/creation-idempotency";
import type {
  VideoReadRepository,
  VideoDetailRow,
  VideoDetail,
} from "../../persistence/contracts/video-read-repository";
import type { VideoUploadRepository } from "../../persistence/contracts/video-upload-repository";
import type { VideoMutationRepository } from "../../persistence/contracts/video-mutation-repository";

export type YoutubeCreateRequest = {
  youtube_url: string;
  title: string;
  description: string;
};
export interface VideoManagementDependencies {
  extractYoutubeVideoId(value: string): string | null;
  list: VideoReadRepository["listPage"];
  detail: VideoReadRepository["getDetail"];
  metadata: VideoReadRepository["getMetadata"];
  createYoutube(
    userId: string,
    input: {
      sourceUrl: string;
      youtubeVideoId: string;
      title: string;
      description: string;
    },
    idempotency?: CreationIdempotency,
  ): ReturnType<VideoUploadRepository["createYoutube"]>;
  youtubeCreationRecorded: VideoUploadRepository["youtubeCreationRecorded"];
  update: VideoMutationRepository["update"];
  delete: VideoMutationRepository["delete"];
  fileKey(
    videoId: number,
    userId: string,
  ): Promise<{ found: false } | { found: true; fileKey: string | null }>;
  ownedBy(videoId: number, userId: string): Promise<boolean>;
  mapDetail(row: VideoDetailRow): Promise<VideoDetail>;
  validateTranscript(value: string): string | null;
  requireYoutube(): void;
  /** Reserve one import of the monthly allowance (#2174). A refused import creates nothing. */
  admitYoutubeImport(userId: string, youtubeVideoId: string): Promise<
    | { admitted: true; release(): Promise<void> }
    | { admitted: false; reason: 'user_limit' | 'global_daily' | 'global_monthly' }
  >;
  importYoutubeDescription(videoId: number, userId: string): Promise<YoutubeDescriptionImportStatus>;
  /** Best effort: publication metadata, including Made for Kids (#2204). */
  recordYoutubeMetadata?(youtubeVideoId: string): Promise<void>;
  storageBytes(fileKey: string | null): Promise<number | null>;
  dispatch(taskId: number): Promise<void>;
}
