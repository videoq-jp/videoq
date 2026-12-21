import { validationFailure } from '../../application/errors';
import { youtubeUrlTextFailure } from '@videoq/domain/youtube';
import { textValueFailure } from '@videoq/domain/text-value';
import { videoTitleFailure } from '@videoq/domain/video-upload';
import type { CreationIdempotency } from "../../persistence/contracts/creation-idempotency";
import { rejectsYoutubeDescriptionInput, YOUTUBE_DESCRIPTION_READ_ONLY_MESSAGE } from "../../domain/media/youtube-description";
import {
  INVALID_YOUTUBE_URL_MESSAGE,
} from "../../domain/media/youtube";
import type {
  VideoManagementDependencies,
  YoutubeCreateRequest,
} from "./management-ports";

export function createVideoManagementService(
  deps: VideoManagementDependencies,
) {
  async function dispatchCleanupTask(taskId: number | null): Promise<void> {
    if (taskId !== null) await deps.dispatch(taskId);
  }

  async function listUserVideos(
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
    const error = textValueFailure(query.q ?? '') ?? textValueFailure(query.status ?? '');
    if (error) throw validationFailure(error);
    return deps.list(
      userId,
      {
        keyword: query.q?.trim() ?? "",
        statusFilter: query.status?.trim() ?? "",
        sortKey: query.ordering?.trim() ?? "",
        tagIds: query.tags ?? null,
      },
      limit,
      offset,
    );
  }

  async function createUserYoutubeVideo(
    userId: string,
    body: YoutubeCreateRequest,
    idempotency?: CreationIdempotency,
  ) {
    const descriptionError = textValueFailure(body.description);
    if (descriptionError) return { fieldError: { description: [descriptionError] } } as const;
    const titleError = videoTitleFailure(body.title);
    if (titleError) return { fieldError: { title: [titleError] } } as const;
    body = { ...body, title: body.title.trim() };
    deps.requireYoutube();
    body = { ...body, youtube_url: body.youtube_url.trim() };
    if (youtubeUrlTextFailure(body.youtube_url)) return { fieldError: { youtube_url: [INVALID_YOUTUBE_URL_MESSAGE] } } as const;
    const youtubeVideoId = deps.extractYoutubeVideoId(body.youtube_url);
    if (youtubeVideoId === null) {
      return {
        fieldError: { youtube_url: [INVALID_YOUTUBE_URL_MESSAGE] },
      } as const;
    }

    // A replay of an already accepted creation writes nothing, so it neither carries new
    // text nor consumes another import.
    const replay = idempotency ? await deps.youtubeCreationRecorded(userId, idempotency) : false;
    if (rejectsYoutubeDescriptionInput(body.description, "") && !replay) {
      return { fieldError: { description: [YOUTUBE_DESCRIPTION_READ_ONLY_MESSAGE] } } as const;
    }

    const admission = replay ? null : await deps.admitYoutubeImport(userId, youtubeVideoId);
    if (admission && !admission.admitted) return { youtubeImportRefused: admission.reason } as const;
    let created: Awaited<ReturnType<typeof deps.createYoutube>>;
    try {
      created = await deps.createYoutube(
        userId,
        {
          sourceUrl: body.youtube_url,
          youtubeVideoId,
          title: body.title,
          description: "",
        },
        idempotency,
      );
    } catch (error) {
      await admission?.release();
      throw error;
    }
    if ("idempotencyConflict" in created) {
      await admission?.release();
      return created;
    }
    // A concurrent replay can still resolve to the earlier video; its import was already counted.
    if (created.reused) await admission?.release();
    const descriptionImport = created.reused ? undefined : await deps.importYoutubeDescription(created.videoId, userId);
    if (!created.reused) await deps.recordYoutubeMetadata?.(youtubeVideoId);
    if (created.taskId !== null) {
      await deps.dispatch(created.taskId);
    }
    const video = await deps.detail(created.videoId, userId);
    return {
      video: video && descriptionImport ? { ...video, youtube_description_import: descriptionImport } : video,
      reused: created.reused,
    } as const;
  }

  async function patchUserVideo(
    videoId: number,
    userId: string,
    fields: { title?: string; description?: string; transcript?: string },
    precondition?: { expectedTranscript?: string },
  ) {
    for (const field of ['description', 'transcript'] as const) {
      const value = fields[field];
      const error = value === undefined ? null : textValueFailure(value);
      if (error) {
        if (!await deps.ownedBy(videoId, userId)) return { notFound: true } as const;
        return { fieldError: { [field]: [error] } } as const;
      }
    }
    if (fields.title !== undefined) {
      const error = videoTitleFailure(fields.title);
      if (error) {
        if (!await deps.ownedBy(videoId, userId)) return { notFound: true } as const;
        return { fieldError: { title: [error] } } as const;
      }
      fields = { ...fields, title: fields.title.trim() };
    }
    if (fields.transcript !== undefined) {
      const srtErr = deps.validateTranscript(fields.transcript);
      if (srtErr) {
        if (!(await deps.ownedBy(videoId, userId)))
          return { notFound: true } as const;
        return { fieldError: { transcript: [srtErr] } } as const;
      }
    }

    if (fields.description !== undefined) {
      const current = await deps.metadata(videoId, userId);
      if (!current) return { notFound: true } as const;
      if (current.source_type === "youtube") {
        const { description, ...editable } = fields;
        if (rejectsYoutubeDescriptionInput(description, current.description)) {
          return { fieldError: { description: [YOUTUBE_DESCRIPTION_READ_ONLY_MESSAGE] } } as const;
        }
        fields = editable;
      }
    }

    const res = precondition ? await deps.update(videoId, userId, fields, precondition) : await deps.update(videoId, userId, fields);
    if ("notFound" in res) return { notFound: true } as const;
    if ("conflict" in res) return { conflict: true } as const;

    if (res.reindexTaskId !== null) {
      await deps.dispatch(res.reindexTaskId);
    }
    return { video: await deps.mapDetail(res.row) } as const;
  }

  async function deleteUserVideo(videoId: number, userId: string) {
    const info = await deps.fileKey(videoId, userId);
    if (!info.found) return { notFound: true } as const;

    const fileSize = await deps.storageBytes(info.fileKey);

    const deleted = await deps.delete(videoId, userId, {
      fallbackStorageBytes: fileSize,
    });
    if (!deleted.deleted) return { notFound: true } as const;

    await dispatchCleanupTask(deleted.cleanupTaskId);

    return { ok: true } as const;
  }

  return {
    listUserVideos,
    createUserYoutubeVideo,
    patchUserVideo,
    deleteUserVideo,
  };
}
