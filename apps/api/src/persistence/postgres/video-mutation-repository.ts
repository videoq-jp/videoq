import { youtubeManualRetry, youtubeRecoveryJobId } from '../../domain/media/youtube-retry-policy';
import {
  videoDeletionAllowed,
  videoCleanup,
  videoAbortRefundAllowed,
} from "../../domain/media/video-mutation";
import {
  planVideoPatch,
  videoRefundBooleanLogic,
} from "../../domain/media/video-mutation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { withDb, type Db } from "../../db/pool";
import {
  sceneEmbeddings,
  mcpIdempotencyRecords,
  videos,
  videoYoutubeRecovery as recovery,
} from "../../db/schema";
import {
  insertJobTask,
  insertStorageCleanupTask,
} from "./external-task-repository";
import {
  buildJobMessage,
  JOB_REINDEX_VIDEO_TRANSCRIPT,
} from "../../lib/job-message";
import { refundUnconfirmedUpload } from "./storage-quota";
import { readVideoDetail, videoDetailSelect } from "./video-read-repository";
import type { Bindings } from "../../types/bindings";
import {
  validateVideoDeletionOptions,
  type VideoMutationRepository,
} from "../contracts/video-mutation-repository";

export async function updateVideo(
  env: Bindings,
  videoId: number,
  userId: string,
  fields: { title?: string; description?: string; transcript?: string },
  precondition: { expectedTranscript?: string } = {},
): Promise<
  | { notFound: true }
  | { conflict: true }
  | {
      row: NonNullable<Awaited<ReturnType<typeof readVideoDetail>>>;
      reindexTaskId: number | null;
    }
> {
  return withDb(env, async (db) =>
    db.transaction(async (tx) => {
      // Compare under the row lock without transferring a potentially large transcript.
      const [changes] = await tx
        .select({
          title:
            fields.title === undefined
              ? sql<boolean>`false`
              : sql<boolean>`${videos.title} IS DISTINCT FROM ${fields.title}`,
          description:
            fields.description === undefined
              ? sql<boolean>`false`
              : sql<boolean>`${videos.description} IS DISTINCT FROM ${fields.description}`,
          transcript:
            fields.transcript === undefined
              ? sql<boolean>`false`
              : sql<boolean>`COALESCE(${videos.transcript}, '') IS DISTINCT FROM ${fields.transcript}`,
          stale:
            precondition.expectedTranscript === undefined
              ? sql<boolean>`false`
              : sql<boolean>`COALESCE(${videos.transcript}, '') IS DISTINCT FROM ${precondition.expectedTranscript}`,
        })
        .from(videos)
        .where(and(eq(videos.id, videoId), eq(videos.userId, userId)))
        .for("update")
        .limit(1);
      if (!changes) return { notFound: true } as const;
      if (changes.stale) return { conflict: true } as const;

      const plan = planVideoPatch(fields, changes);
      const patch = plan.patch;
      const row =
        Object.keys(patch).length > 0
          ? (
              await tx
                .update(videos)
                .set(patch)
                .where(and(eq(videos.id, videoId), eq(videos.userId, userId)))
                .returning(videoDetailSelect)
            )[0]
          : await readVideoDetail(tx, videoId, userId);
      if (!row) throw new Error("Locked video disappeared.");

      if (plan.syncTitle) {
        await tx
          .update(sceneEmbeddings)
          .set({
            langchainMetadata: sql`jsonb_set(
              COALESCE(${sceneEmbeddings.langchainMetadata}::jsonb, '{}'::jsonb),
              '{video_title}',
              to_jsonb(${fields.title!}::text)
            )`,
          })
          .where(eq(sceneEmbeddings.videoId, videoId));
      }
      let reindexTaskId: number | null = null;
      if (plan.reindex) {
        const message = buildJobMessage(JOB_REINDEX_VIDEO_TRANSCRIPT, {
          video_id: videoId,
        });
        const task = await insertJobTask(tx, { message });
        reindexTaskId = task.id;
      }
      return {
        row,
        reindexTaskId,
      } as const;
    }),
  );
}

export async function deleteVideoCascade(
  env: Bindings,
  videoId: number,
  userId: string,
  options: {
    expectedStatus?: string;
    expectedFileKey?: string;
    fallbackStorageBytes?: number | null;
    /** Recheck abandonment under the row lock, after a concurrent part request. */
    inactiveBefore?: Date;
  } = {},
): Promise<
  | { deleted: false; cleanupTaskId: null }
  | { deleted: true; cleanupTaskId: number | null }
> {
  return withDb(env, db => db.transaction(tx => deleteVideoInTransaction(tx, videoId, userId, options)));
}

export async function deleteVideoInTransaction(
  tx: Parameters<Parameters<Db["transaction"]>[0]>[0],
  videoId: number,
  userId: string,
  options: {
    expectedStatus?: string;
    expectedFileKey?: string;
    fallbackStorageBytes?: number | null;
    /** Recheck abandonment under the row lock, after a concurrent part request. */
    inactiveBefore?: Date;
  } = {},
): Promise<
  | { deleted: false; cleanupTaskId: null }
  | { deleted: true; cleanupTaskId: number | null }
> {
  const locked = await tx
    .select({
      status: videos.status,
      file: videos.file,
      multipart: videos.multipartUpload,
      heartbeat: videos.uploadHeartbeatAt,
      uploadPeriod: videos.uploadUsagePeriodStart,
    })
    .from(videos)
    .where(and(eq(videos.id, videoId), eq(videos.userId, userId)))
    .for("update")
    .limit(1);
  if (!videoDeletionAllowed(locked[0], options)) {
    return { deleted: false, cleanupTaskId: null } as const;
  }
  const { fileKey, bytes: cleanupBytes } = videoCleanup(
    locked[0].file,
    options.fallbackStorageBytes,
  );
  const cleanupTaskId = fileKey
    ? await insertStorageCleanupTask(tx, {
        dedupeKey: `storage:video:${videoId}`,
        userId,
        fileKey,
        bytes: cleanupBytes,
        ...(locked[0].multipart
          ? { multipartUploadId: locked[0].multipart.uploadId }
          : {}),
      })
    : null;

  // A completed upload consumes its month's allowance even after deletion.
  // Row locking + the delete make abort refunds idempotent. A previous
  // month's reservation cannot subtract from a new month's usage.
  if (
    videoAbortRefundAllowed(
      locked[0].status,
      cleanupBytes,
      videoRefundBooleanLogic,
    ) &&
    locked[0].uploadPeriod &&
    cleanupBytes
  ) {
    await refundUnconfirmedUpload(
      tx,
      userId,
      cleanupBytes,
      locked[0].uploadPeriod,
    );
  }

  await tx
    .delete(mcpIdempotencyRecords)
    .where(
      and(
        eq(mcpIdempotencyRecords.userId, userId),
        eq(mcpIdempotencyRecords.resourceId, videoId),
        inArray(mcpIdempotencyRecords.action, [
          "request_video_upload",
          "create_youtube_video",
        ]),
      ),
    );

  // No FK; remove vector rows so orphan embeddings do not linger.
  await tx
    .delete(sceneEmbeddings)
    .where(eq(sceneEmbeddings.videoId, videoId));

  // FK cascades remove tags and course memberships.
  await tx
    .delete(videos)
    .where(and(eq(videos.id, videoId), eq(videos.userId, userId)));
  return { deleted: true, cleanupTaskId } as const;
}

export function createPostgresVideoMutationRepository(
  env: Bindings,
  clock: () => number = Date.now,
): VideoMutationRepository {
  return {
    youtubeRecovery: (videoId, userId) => withDb(env, async db => {
      const [state] = await db.select({ manualAttempts: recovery.manualAttempts, manualAttemptTimes: recovery.manualAttemptTimes, manualWindowStartedAt: recovery.manualWindowStartedAt,
        lastManualAttemptAt: recovery.lastManualAttemptAt, automaticAttempts: recovery.automaticAttempts,
        automaticRetryPending: recovery.automaticRetryPending }).from(recovery).innerJoin(videos, eq(videos.id, recovery.videoId))
        .where(and(eq(videos.id, videoId), eq(videos.userId, userId), eq(videos.sourceType, 'youtube')));
      return state ?? null;
    }),
    retryYoutube: (videoId, userId) => withDb(env, db => db.transaction(async tx => {
      const [video] = await tx.select({ id: videos.id }).from(videos)
        .where(and(eq(videos.id, videoId), eq(videos.userId, userId), eq(videos.sourceType, 'youtube'), eq(videos.status, 'error'))).for('update');
      if (!video) return { accepted: false, taskId: null };
      const [current] = await tx.select().from(recovery).where(eq(recovery.videoId, videoId));
      const decision = youtubeManualRetry(current ?? null, clock());
      if (!decision.allowed) return { accepted: false, taskId: null, retryAfterSeconds: decision.retryAfterSeconds };
      const generation = crypto.randomUUID();
      const next = { generation, ...decision.budget, automaticAttempts: 0, automaticRetryPending: false };
      await tx.insert(recovery).values({ videoId, ...next }).onConflictDoUpdate({ target: recovery.videoId, set: next });
      await tx.update(videos).set({ status: 'pending', errorMessage: '' }).where(eq(videos.id, videoId));
      const message = buildJobMessage('transcribe_video', { video_id: videoId }, youtubeRecoveryJobId(generation, generation));
      const task = await insertJobTask(tx, { message });
      return { accepted: true, taskId: task.id };
    })),
    update: (videoId, userId, fields, precondition) =>
      updateVideo(env, videoId, userId, fields, precondition),
    delete: async (videoId, userId, options = {}) => {
      validateVideoDeletionOptions(options);
      return await deleteVideoCascade(env, videoId, userId, options);
    },
  };
}
