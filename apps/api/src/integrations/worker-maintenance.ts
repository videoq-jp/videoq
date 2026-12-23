import { readReindexPage } from '../features/worker-internal/reindex-service';
import { finishTranscriptionRun } from '../features/worker-internal/transcription-service';
import { persistenceBackend } from '../persistence/backend';
import {
  createReindexRepository, createTranscriptionCheckpoints, createWorkerTranscriptionRepository,
} from '../persistence/factory';
import type { Bindings } from '../types/bindings';
import type { SceneMaintenanceOptions } from '../features/maintenance/ports';

/** Runtime composition of worker maintenance services with the selected persistence backend. */
export async function maintainSceneIndex(env: Bindings, options: SceneMaintenanceOptions = {}) {
  if (persistenceBackend(env) !== "d1") return { claimed: 0, completed: 0, pending: 0, failed: 0, leaseLost: 0, reconciled: 0, verified: 0, repairQueued: 0 };
  if (!env.DB) throw new Error("D1 DB binding is required");
  const [{ maintainD1SceneIndex }, embedding] = await Promise.all([
    import("./d1-maintenance/scene-index-maintenance"), import("../lib/embedding-contract"),
  ]);
  const dimensions = embedding.embeddingDimensions(embedding.resolveEmbeddingConfig(env)) as 768 | 1536;
  return maintainD1SceneIndex(env.DB, { 1536: env.SCENE_VECTORIZE_1536, 768: env.SCENE_VECTORIZE_768 }, dimensions, await embedding.embeddingFingerprint(embedding.resolveEmbeddingConfig(env)), options);
}

export async function finishWorkerTranscriptionRun(env: Bindings, videoId: number, runId: string, transcript: string | null) {
  const checkpoints = await createTranscriptionCheckpoints(env);
  const transcription = await createWorkerTranscriptionRepository(env);
  return finishTranscriptionRun(checkpoints, transcription, videoId, runId, transcript);
}

export async function maintainVisualObjects(env: Bindings) {
  if (persistenceBackend(env)!=="d1") return {claimed:0,cleaned:0,failed:0};
  if (!env.DB) throw new Error("D1 DB binding is required");
  const [{maintainD1VisualObjects},{deleteR2Object}]=await Promise.all([
    import("./d1-maintenance/visual-object-maintenance"),import("./media"),
  ]);
  return maintainD1VisualObjects(env.DB,key=>deleteR2Object(env,key));
}

export async function readWorkerReindexPage(env:Bindings,input:{afterId:number;dimensions:768|1536;profile:string;model:string}) {
  if (persistenceBackend(env)!=="d1") throw new Error("Worker reindex API requires D1");
  return readReindexPage({
    repository: () => createReindexRepository(env),
    configuration: async () => {
      const embedding = await import("../lib/embedding-contract");
      const config = embedding.resolveEmbeddingConfig(env);
      return { dimensions: embedding.embeddingDimensions(config), profile: config.profile ?? 'openai', model: config.model };
    },
    indexDimensions: async dimensions => {
      const index = dimensions === 768 ? env.SCENE_VECTORIZE_768 : env.SCENE_VECTORIZE_1536;
      return index ? (await index.describe()).dimensions : null;
    },
  }, input);
}
