import { importYoutubeDescription } from './youtube-description-import';
import { recordYoutubePublicationMetadata } from './youtube-publication-metadata';
import { admitYoutubeImport } from './youtube-import-admission';
import { extractYoutubeVideoId } from "../lib/youtube";
import { requireFeature } from "../lib/deployment";
import {
  listVideosPage,
  getVideoDetail,
  getVideoMetadata,
  mapVideoDetailRow,
  updateVideo,
  getVideoFileKey,
  deleteVideoCascade,
  createYoutubeVideo,
  youtubeCreationRecorded,
} from "../repositories/video-repository";
import { validateTranscriptSrt } from "../lib/srt";
import { videoOwnedBy } from "../repositories/membership-repository";
import { resolveStorageBytesForRelease } from "../lib/upload-reconcile";

import type { Bindings } from "../types/bindings";
import { processExternalTaskById } from "../lib/external-tasks";

import { createVideoManagementService } from "../features/videos/management-service";

export function videoManagementService(env: Bindings) {
  return createVideoManagementService({
    extractYoutubeVideoId,
    importYoutubeDescription: (id, userId) => importYoutubeDescription(env, id, userId),
    recordYoutubeMetadata: youtubeVideoId => recordYoutubePublicationMetadata(env, youtubeVideoId),
    list: (...args) => listVideosPage(env, ...args),
    detail: (...args) => getVideoDetail(env, ...args),
    metadata: (...args) => getVideoMetadata(env, ...args),
    createYoutube: (...args) => createYoutubeVideo(env, ...args),
    youtubeCreationRecorded: (...args) => youtubeCreationRecorded(env, ...args),
    update: (...args) => updateVideo(env, ...args),
    delete: (...args) => deleteVideoCascade(env, ...args),
    fileKey: (...args) => getVideoFileKey(env, ...args),
    ownedBy: (...args) => videoOwnedBy(env, ...args),
    mapDetail: (row) => mapVideoDetailRow(env, row),
    validateTranscript: validateTranscriptSrt,
    requireYoutube: () => requireFeature(env, "youtube"),
    admitYoutubeImport: (userId, youtubeVideoId) => admitYoutubeImport(env, userId, youtubeVideoId),
    storageBytes: (key) => resolveStorageBytesForRelease(env, key),
    dispatch: async (id) => {
      await processExternalTaskById(env, id);
    },
  });
}
