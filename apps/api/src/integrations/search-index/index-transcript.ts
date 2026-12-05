import { sceneIndexAdmission, sceneTranscriptState, sceneTranscriptRequired } from '../../domain/search/index-lifecycle';
import { SafeJobError } from '../../domain/operations/job-failure';
import pg from 'pg';
import { executeTranscriptIndex } from '../../application/search-index-execution';
import { executeSceneIndex } from '../../application/scene-index-execution';
import { embeddingIdentity, embeddingFingerprint, embeddingDimensions, embeddingTable, resolveEmbeddingConfig } from '../../lib/embedding-contract';
import { embedTexts } from '../../lib/embeddings';
import { armMaintenance } from '../../lib/task-scheduler';
import { createWorkerScenePersistence } from '../../persistence/factory';
import { persistenceBackend } from '../../persistence/backend';
import { databaseConnectionString } from '../../db/pool';
import { replacePostgresTranscriptIndex, validateTranscriptVectorStorage, clearPostgresTranscriptIndex } from '../../persistence/postgres/transcript-index-writer';
import { splitTranscriptForIndex } from './scene-splitter';
import { sceneIndexCount } from './outcome';
import type { Bindings } from '../../types/bindings';

export async function indexTranscript(env: Bindings, videoId: number, options: { finishIndexing?: boolean; allowEmpty?: boolean; retryGeneration?: string | null } = {}, signal?: AbortSignal): Promise<number> {
  const config = resolveEmbeddingConfig(env);
  const fingerprint = await embeddingFingerprint(config);
  const dimensions = embeddingDimensions(config) as 768 | 1536;
  if (env.PGVECTOR_COLLECTION_NAME?.trim() && env.PGVECTOR_COLLECTION_NAME.trim() !== embeddingTable(config)) {
    throw new Error('Vector table does not match the selected embedding profile');
  }
  const embed = (texts: string[]) => embedTexts(env, texts, 'document', signal);
  const split = (transcript: string) => splitTranscriptForIndex(env, transcript, signal);
  if (persistenceBackend(env) === 'd1') {
    const { writer, readSource, finish } = await createWorkerScenePersistence(env);
    if (env.TASK_SCHEDULER) await armMaintenance(env, Date.now() + 1000);
    return sceneIndexCount(await executeSceneIndex(videoId, {
      load: async id => {
        const source = await readSource(id);
        if (source && options.retryGeneration !== undefined) {
          const state = await env.DB!.prepare('SELECT generation FROM video_youtube_recovery WHERE video_id=?').bind(id).first<{ generation: string }>();
          if ((state?.generation ?? '') !== (options.retryGeneration ?? '')) return null;
        }
        return source;
      }, finish: source => finish({ ...source, dimensions }),
      newRunId: () => crypto.randomUUID(), dimensions, embed, split,
      start: input => writer.start({ ...input, embeddingFingerprint: fingerprint }), stage: (run, user, scenes) => writer.stage(run, user, scenes),
      publish: (run, user) => writer.publish(run, user),
    }, options));
  }
  const ownPool = !env.DATABASE_POOL;
  const pool = env.DATABASE_POOL ?? new pg.Pool({ connectionString: databaseConnectionString(env), max: 2 });
  const storage = { table: embeddingTable(config), dimensions, fingerprint, identity: embeddingIdentity(config) };
  try {
    const generationProjection = options.retryGeneration === undefined ? '' : ",coalesce((SELECT generation FROM video_youtube_recovery WHERE video_id=videos.id),'') AS retry_generation";
    const { rows } = await pool.query<{ id: number; user_id: string; transcript: string; status: string; file: string | null; retry_generation?: string }>(
      `SELECT id,user_id,transcript,status,file${generationProjection} FROM videos WHERE id=$1`, [videoId],
    );
    const source = rows[0];
    if (!source || options.retryGeneration !== undefined && (source.retry_generation ?? '') !== (options.retryGeneration ?? '')) return 0;
    const admission = sceneIndexAdmission(source.status, !!options.finishIndexing);
    if (admission === 'completed') return 0;
    if (admission === 'not_ready') throw new SafeJobError('INDEX_NOT_READY', true, 'Video is not ready for indexing');
    const empty = sceneTranscriptState(source.transcript) === 'empty';
    if (empty && sceneTranscriptRequired(!!options.finishIndexing, !!options.allowEmpty)) throw new SafeJobError('INVALID_TRANSCRIPT', false, 'Video has no transcript');
    const result = empty ? await clearPostgresTranscriptIndex(pool, { videoId, userId: source.user_id, transcript: source.transcript ?? '', retryGeneration: source.retry_generation }) : await executeTranscriptIndex(videoId, source.transcript, {
      prepareReplacement: async () => {
        await validateTranscriptVectorStorage(pool, storage);
        return (scenes, vectors) => replacePostgresTranscriptIndex(pool, storage, {
          videoId, userId: source.user_id, transcript: source.transcript, retryGeneration: source.retry_generation,
        }, scenes, vectors);
      }, split, embed,
    });
    if (options.finishIndexing) {
      const generationFence = options.retryGeneration === undefined ? '' : " AND coalesce((SELECT generation FROM video_youtube_recovery WHERE video_id=videos.id),'')=$5";
      const updated = await pool.query(
        `UPDATE videos SET status='completed',error_message='' WHERE id=$1 AND user_id=$2 AND status='indexing' AND transcript IS NOT DISTINCT FROM $3 AND NULLIF(file,'') IS NOT DISTINCT FROM NULLIF($4,'')${generationFence} RETURNING id`,
        [videoId, source.user_id, source.transcript, source.file, ...(options.retryGeneration === undefined ? [] : [options.retryGeneration ?? ''])],
      );
      if (!updated.rowCount) {
        const current = await pool.query<{ status: string }>('SELECT status FROM videos WHERE id=$1 AND user_id=$2', [videoId, source.user_id]);
        if (sceneIndexAdmission(current.rows[0]?.status, true) === 'proceed') throw new SafeJobError('INDEX_SOURCE_CHANGED', true, 'Video changed before indexing completion; retry');
      }
    }
    return result;
  } finally { if (ownPool) await pool.end(); }
}
