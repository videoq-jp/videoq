import { WORKERS_AI_TRANSCRIPTION_MODEL, transcriptionAudioRequest, transcribeWorkersAi } from "../../lib/workers-ai-transcription";
import { parseBackgroundJob } from '../../application/background-job';
import { createJobTask } from '../../repositories/external-task-repository';
import { processExternalTaskById } from '../../lib/external-tasks';
import { TRANSCRIPTION_FAILURES, transcriptionFailureAllowed, validTranscriptionPlan, validTranscriptionSegments } from '../../domain/media/transcription-policy';
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { embedTexts } from "../../lib/embeddings";
import { embeddingFingerprint, resolveEmbeddingConfig } from "../../lib/embedding-contract";
import { armMaintenance } from "../../lib/task-scheduler";
import type { AppEnv } from "../../types/bindings";
import { createJobRepository, createWorkerScenePersistence, createProcessingQuotaRepository, createWorkerTranscriptionRepository, createTranscriptionCheckpoints, createVisualCheckpoints, createYoutubeTranscriptCacheRepository } from "../../persistence/factory";
import { YOUTUBE_TRANSCRIPT_CACHE_TTL_DAYS, youtubeImportFunding } from "@videoq/domain/youtube-import";
import { finishWorkerTranscriptionRun, readWorkerReindexPage } from "../../integrations/worker-maintenance";

const identity = z.object({
  jobId: z.string().min(1).max(128),
  jobType: z.string().min(1).max(64),
  payloadSha256: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
const lease = z.object({ jobId: z.string().min(1).max(128), leaseToken: z.string().uuid() }).strict();
const failure = lease.extend({ errorCode: z.literal("WORKER_EXECUTION_FAILED") });
const actions = new Set(["claim", "complete", "fail", "heartbeat", "enqueue"]);
const encoder = new TextEncoder();

/** Sign the exact bytes, audience and operation. Credentials expire after 60s;
 * replays are fenced by the job identity and repository lease token.
 * `secrets` may list the current key and an optional previous key so the shared
 * secret can be rotated without downtime; each key is checked with HMAC verify
 * (constant time) and keys shorter than 32 bytes are ignored. */
export async function verifyWorkerRequest(request: Request, secrets: string | undefined | readonly (string | undefined)[], body: string, now = Date.now()): Promise<boolean> {
  const candidates: readonly (string | undefined)[] = typeof secrets === "string" || secrets === undefined ? [secrets] : secrets;
  const keys = candidates.filter((secret): secret is string => !!secret && encoder.encode(secret).length >= 32);
  if (!keys.length) return false;
  const timestamp = request.headers.get("x-videoq-worker-timestamp") ?? "";
  const signature = request.headers.get("x-videoq-worker-signature") ?? "";
  if (!/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/.test(signature)) return false;
  const age = Math.floor(now / 1000) - Number(timestamp);
  if (age < -5 || age > 60) return false;
  const url = new URL(request.url);
  if (url.search) return false;
  const message = encoder.encode(`videoq-worker-v1\n${timestamp}\n${request.method}\n${url.origin}\n${url.pathname}\n${body}`);
  const bytes = Uint8Array.from(signature.match(/../g)!, value => parseInt(value, 16));
  let verified = false;
  for (const secret of keys) {
    const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    // Check every key so timing does not reveal which key matched.
    if (await crypto.subtle.verify("HMAC", key, bytes, message)) verified = true;
  }
  return verified;
}

/** The current key first, then the optional key kept only during rotation. */
export function workerSecrets(env: { WORKER_INTERNAL_API_SECRET?: string; WORKER_INTERNAL_API_SECRET_PREVIOUS?: string }): (string | undefined)[] {
  return [env.WORKER_INTERNAL_API_SECRET, env.WORKER_INTERNAL_API_SECRET_PREVIOUS];
}

export const workerInternalRoutes = new Hono<AppEnv>();
workerInternalRoutes.use("/jobs/*", bodyLimit({ maxSize: 8192, onError: c => c.json({ error: "BODY_TOO_LARGE" }, 413) }));
workerInternalRoutes.post("/jobs/:action", async c => {
  c.header("Cache-Control", "no-store");
  const action = c.req.param("action");
  if (!actions.has(action)) return c.json({ error: "NOT_FOUND" }, 404);
  const body = await c.req.text();
  if (!await verifyWorkerRequest(c.req.raw, workerSecrets(c.env), body)) {
    return c.json({ error: "UNAUTHORIZED" }, 401);
  }
  let input: unknown;
  try { input = JSON.parse(body); } catch { return c.json({ error: "INVALID_REQUEST" }, 400); }
  if (action === "enqueue") {
    let message;
    try { message = parseBackgroundJob(input); } catch { return c.json({ error: "INVALID_REQUEST" }, 400); }
    if (message.type === 'delete_account_data') return c.json({ error: "INVALID_REQUEST" }, 400);
    if (c.env.TASK_SCHEDULER) await armMaintenance(c.env, Date.now() + 1000);
    const task = await createJobTask(c.env, { message });
    await processExternalTaskById(c.env, task.id);
    return c.json({ messageId: message.job_id });
  }
  if (action === "claim") {
    const parsed = identity.safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const repo = await createJobRepository(c.env);
    return c.json(await repo.claim(parsed.data));
  }
  const parsed = (action === "fail" ? failure : lease).safeParse(input);
  if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
  const repo = await createJobRepository(c.env);
  const { jobId, leaseToken } = parsed.data;
  const updated = action === "complete" ? await repo.complete(jobId, leaseToken)
    : action === "heartbeat" ? await repo.heartbeat(jobId, leaseToken)
    : await repo.fail(jobId, leaseToken, "WORKER_EXECUTION_FAILED");
  return c.json({ updated });
});


const userId = z.string().min(1).max(128);
const runId = z.string().uuid();
// Imported sources retain their SHA-256 revision; native writes use UUIDs.
// Persistence still compares the exact owner, revision and file snapshot.
const sourceRevisionToken = z.union([z.string().uuid(), z.string().regex(/^[a-f0-9]{64}$/)]);
const sourceRequest = z.object({ videoId: z.number().int().positive().safe() }).strict();
const startRequest = sourceRequest.extend({
  runId, userId, sourceRevision: sourceRevisionToken, dimensions: z.union([z.literal(768), z.literal(1536)]),
  embeddingFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  expectedScenes: z.number().int().min(0).max(1_000_000),
}).strict();
const finishRequest = sourceRequest.extend({ userId, sourceRevision: sourceRevisionToken, fileKey: z.string().max(4096),
  dimensions: z.union([z.literal(768), z.literal(1536)]),
}).strict();
const publishRequest = z.object({ runId, userId }).strict();
const stageRequest = publishRequest.extend({ scenes: z.array(z.object({
  id: z.string().min(1).max(64), content: z.string().max(900_000),
  startTime: z.string().max(64), endTime: z.string().max(64),
  evidenceType: z.enum(["transcript", "visual"]).optional(),
  embedding: z.array(z.number().finite()).min(768).max(1536),
}).strict()).max(20) }).strict();
workerInternalRoutes.use("/scene-index/*", bodyLimit({ maxSize: 1_000_000, onError: c => c.json({ error: "BODY_TOO_LARGE" }, 413) }));
workerInternalRoutes.post("/scene-index/:action", async c => {
  c.header("Cache-Control", "no-store");
  const action = c.req.param("action");
  if (!["source", "start", "stage", "publish", "finish"].includes(action)) return c.json({ error: "NOT_FOUND" }, 404);
  const body = await c.req.text();
  if (!await verifyWorkerRequest(c.req.raw, workerSecrets(c.env), body)) return c.json({ error: "UNAUTHORIZED" }, 401);
  let input: unknown;
  try { input = JSON.parse(body); } catch { return c.json({ error: "INVALID_REQUEST" }, 400); }
  // Arm before mutations so a dropped request cannot strand durable index tasks.
  if (action !== "source" && c.env.TASK_SCHEDULER) await armMaintenance(c.env, Date.now() + 1000);
  if (action === "source") {
    const parsed = sourceRequest.safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const persistence = await createWorkerScenePersistence(c.env);
    return c.json({ source: await persistence.readSource(parsed.data.videoId) });
  }
  if (action === "finish") {
    const parsed = finishRequest.safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const persistence = await createWorkerScenePersistence(c.env);
    return c.json({ status: await persistence.finish(parsed.data) });
  }
  if (action === "start") {
    const parsed = startRequest.safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const { writer } = await createWorkerScenePersistence(c.env);
    return c.json({ accepted: await writer.start(parsed.data) });
  }
  if (action === "stage") {
    const parsed = stageRequest.safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const { writer } = await createWorkerScenePersistence(c.env);
    return c.json({ accepted: await writer.stage(parsed.data.runId, parsed.data.userId, parsed.data.scenes) });
  }
  const parsed = publishRequest.safeParse(input);
  if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
  const { writer } = await createWorkerScenePersistence(c.env);
  return c.json({ accepted: await writer.publish(parsed.data.runId, parsed.data.userId) });
});


workerInternalRoutes.use("/processing/*", bodyLimit({ maxSize: 8192, onError: c => c.json({ error: "BODY_TOO_LARGE" }, 413) }));
workerInternalRoutes.post("/processing/reserve", async c => {
  c.header("Cache-Control", "no-store");
  const body = await c.req.text();
  if (!await verifyWorkerRequest(c.req.raw, workerSecrets(c.env), body)) return c.json({ error: "UNAUTHORIZED" }, 401);
  let input: unknown;
  try { input = JSON.parse(body); } catch { return c.json({ error: "INVALID_REQUEST" }, 400); }
  const parsed = sourceRequest.extend({ seconds: z.number().int().positive().max(2_147_483_647) }).strict().safeParse(input);
  if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
  const repository = await createProcessingQuotaRepository(c.env);
  return c.json(await repository.reserve(parsed.data.videoId, parsed.data.seconds));
});


const transcriptionSnapshot = sourceRequest.extend({ userId, sourceRevision: sourceRevisionToken, fileKey: z.string().max(4096), retryGeneration: z.string().uuid().nullable().optional() }).strict();
const transcriptionBegin = transcriptionSnapshot.extend({ expectedStatus: z.enum(["pending", "error", "processing"]) }).strict();
const transcriptionFinish = transcriptionSnapshot.extend({ transcript: z.string().max(1_800_000).nullable(),
  errorCode: z.enum(TRANSCRIPTION_FAILURES).nullable(),
}).strict();
const youtubeVideoIdField = z.string().regex(/^[A-Za-z0-9_-]{11}$/);
const youtubeCacheGet = z.object({ youtubeVideoId: youtubeVideoIdField }).strict();
const youtubeCachePut = youtubeCacheGet.extend({
  transcript: z.string().min(1).max(1_800_000),
  durationSeconds: z.number().int().nonnegative().max(2_147_483_647),
}).strict();
workerInternalRoutes.use("/transcription/*", bodyLimit({ maxSize: 1_900_000, onError: c => c.json({ error: "BODY_TOO_LARGE" }, 413) }));
workerInternalRoutes.post("/transcription/:action", async c => {
  c.header("Cache-Control", "no-store");
  const action = c.req.param("action");
  if (!["source", "begin", "finish", "youtube-cache-get", "youtube-cache-put"].includes(action)) return c.json({ error: "NOT_FOUND" }, 404);
  const body = await c.req.text();
  if (!await verifyWorkerRequest(c.req.raw, workerSecrets(c.env), body)) return c.json({ error: "UNAUTHORIZED" }, 401);
  let input: unknown;
  try { input = JSON.parse(body); } catch { return c.json({ error: "INVALID_REQUEST" }, 400); }
  if (action === "source") {
    const parsed = sourceRequest.safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const repo = await createWorkerTranscriptionRepository(c.env);
    const source = await repo.readSource(parsed.data.videoId);
    // Under operator funding the worker uses VideoQ's key only, so a saved user key never leaves the API.
    if (source && youtubeImportFunding(c.env.YOUTUBE_IMPORT_FUNDING) === "operator") source.searchapiKeyEncrypted = null;
    return c.json({ source });
  }
  if (action === "youtube-cache-get" || action === "youtube-cache-put") {
    // The shared caption cache exists only while VideoQ pays TranscriptAPI (#2174).
    if (youtubeImportFunding(c.env.YOUTUBE_IMPORT_FUNDING) !== "operator") return c.json({ cached: null, stored: false });
    const repo = await createYoutubeTranscriptCacheRepository(c.env);
    if (action === "youtube-cache-get") {
      const parsed = youtubeCacheGet.safeParse(input);
      if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
      const freshAfter = new Date(Date.now() - YOUTUBE_TRANSCRIPT_CACHE_TTL_DAYS * 86_400_000).toISOString();
      return c.json({ cached: await repo.get(parsed.data.youtubeVideoId, freshAfter) });
    }
    const parsed = youtubeCachePut.safeParse(input);
    if (!parsed.success || new TextEncoder().encode(parsed.data.transcript).length > 1_800_000) return c.json({ error: "INVALID_REQUEST" }, 400);
    await repo.put(parsed.data.youtubeVideoId, { transcript: parsed.data.transcript, durationSeconds: parsed.data.durationSeconds });
    return c.json({ stored: true });
  }
  if (action === "begin") {
    const parsed = transcriptionBegin.safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const repo = await createWorkerTranscriptionRepository(c.env);
    return c.json({ accepted: await repo.begin(parsed.data, parsed.data.expectedStatus) });
  }
  const parsed = transcriptionFinish.safeParse(input);
  if (!parsed.success || !transcriptionFailureAllowed(parsed.data.transcript, parsed.data.errorCode) ||
    (parsed.data.transcript !== null && new TextEncoder().encode(parsed.data.transcript).length > 1_800_000)) return c.json({ error: "INVALID_REQUEST" }, 400);
  if (c.env.TASK_SCHEDULER) await armMaintenance(c.env, Date.now() + 1000);
  const repo = await createWorkerTranscriptionRepository(c.env);
  const status = await repo.finish(parsed.data, parsed.data.transcript, parsed.data.errorCode);
  const source = await repo.readSource(parsed.data.videoId);
  const sameGeneration = (source?.retryGeneration ?? null) === (parsed.data.retryGeneration ?? null);
  return c.json({ status, automaticRetryPending: source?.sourceType === 'youtube'
    ? sameGeneration && source.automaticRetryPending === true : source !== null });
});


const checkpointRun = sourceRequest.extend({ runId }).strict();
const checkpointChunk = checkpointRun.extend({ index: z.number().int().min(0).max(9999) }).strict();
const checkpointSave = checkpointChunk.extend({ segments: z.array(z.object({
  start: z.number().finite().nonnegative(), end: z.number().finite().nonnegative(), text: z.string(),
}).strict().refine(segment => validTranscriptionSegments([segment]))).max(10000) }).strict();
const checkpointInit = transcriptionSnapshot.extend({ durationMs: z.number().int().positive().max(3_000_000_000),
  chunkSeconds: z.number().int().min(30).max(300),
}).strict().refine(input => validTranscriptionPlan(input.durationMs, input.chunkSeconds));
workerInternalRoutes.use("/checkpoints/*", bodyLimit({ maxSize: 1_900_000, onError: c => c.json({ error: "BODY_TOO_LARGE" }, 413) }));
workerInternalRoutes.post("/checkpoints/:action", async c => {
  c.header("Cache-Control", "no-store");
  const action = c.req.param("action");
  if (!["load", "initialize", "pending", "state", "save", "failure", "segments", "reject", "finish"].includes(action)) return c.json({ error: "NOT_FOUND" }, 404);
  const body = await c.req.text();
  if (!await verifyWorkerRequest(c.req.raw, workerSecrets(c.env), body)) return c.json({ error: "UNAUTHORIZED" }, 401);
  let input: unknown;
  try { input = JSON.parse(body); } catch { return c.json({ error: "INVALID_REQUEST" }, 400); }
  if (action === "load") {
    const parsed = sourceRequest.extend({ runId: runId.optional() }).strict().safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const repo = await createTranscriptionCheckpoints(c.env);
    return c.json({ run: await repo.load(parsed.data.videoId, parsed.data.runId) });
  }
  if (action === "initialize") {
    const parsed = checkpointInit.safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const repo = await createTranscriptionCheckpoints(c.env);
    return c.json(await repo.initialize(parsed.data, parsed.data.durationMs, parsed.data.chunkSeconds));
  }
  if (action === "pending") {
    const parsed = z.object({ runId, afterIndex: z.number().int().min(0).max(9999).optional() }).strict().safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const repo = await createTranscriptionCheckpoints(c.env);
    return c.json({ indices: await repo.pendingHeads(parsed.data.runId, parsed.data.afterIndex) });
  }
  if (action === "segments") {
    const parsed = checkpointRun.extend({ afterIndex: z.number().int().min(-1).max(9999) }).strict().safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const repo = await createTranscriptionCheckpoints(c.env);
    return c.json(await repo.readSegments(parsed.data.videoId, parsed.data.runId, parsed.data.afterIndex));
  }
  if (action === "reject") {
    const parsed = transcriptionSnapshot.extend({ runId: runId.optional(), index: z.number().int().min(0).max(9999).optional() }).strict().safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const repo = await createTranscriptionCheckpoints(c.env);
    return c.json({ accepted: await repo.rejectNoAudio(parsed.data, parsed.data.runId, parsed.data.index) });
  }
  if (action === "finish") {
    const parsed = checkpointRun.extend({ transcript: z.string().max(1_800_000).nullable() }).strict().safeParse(input);
    if (!parsed.success || parsed.data.transcript !== null && new TextEncoder().encode(parsed.data.transcript).length>1_800_000) return c.json({ error: "INVALID_REQUEST" }, 400);
    if (c.env.TASK_SCHEDULER) await armMaintenance(c.env, Date.now()+1000);
    return c.json(await finishWorkerTranscriptionRun(c.env, parsed.data.videoId, parsed.data.runId, parsed.data.transcript));
  }
  if (action === "save") {
    const parsed = checkpointSave.safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const repo = await createTranscriptionCheckpoints(c.env);
    return c.json({ accepted: await repo.saveChunk(parsed.data.videoId, parsed.data.runId, parsed.data.index, parsed.data.segments) });
  }
  const parsed = checkpointChunk.safeParse(input);
  if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
  const repo = await createTranscriptionCheckpoints(c.env);
  if (action === "state") return c.json(await repo.chunkState(parsed.data.videoId, parsed.data.runId, parsed.data.index));
  await repo.recordFailure(parsed.data.videoId, parsed.data.runId, parsed.data.index);
  return c.json({ accepted: true });
});


const visualIdentity = sourceRequest.extend({ runId }).strict();
workerInternalRoutes.use("/visual/*", bodyLimit({ maxSize: 8192, onError: c => c.json({ error: "BODY_TOO_LARGE" }, 413) }));
workerInternalRoutes.post("/visual/:action", async c => {
  c.header("Cache-Control", "no-store");
  const action = c.req.param("action");
  if (!["load", "initialize", "pending", "chunks", "publish", "ready", "failure", "begin-object"].includes(action)) return c.json({ error: "NOT_FOUND" }, 404);
  const body = await c.req.text();
  if (!await verifyWorkerRequest(c.req.raw, workerSecrets(c.env), body)) return c.json({ error: "UNAUTHORIZED" }, 401);
  let input: unknown;
  try { input = JSON.parse(body); } catch { return c.json({ error: "INVALID_REQUEST" }, 400); }
  if (action === "load") {
    const parsed = sourceRequest.extend({ runId: runId.optional() }).strict().safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const repo = await createVisualCheckpoints(c.env);
    return c.json({ run: await repo.load(parsed.data.videoId, parsed.data.runId) });
  }
  if (action === "initialize") {
    const parsed = sourceRequest.extend({ fileKey:z.string().min(1).max(4096),durationMs:z.number().int().positive().max(36_000_000) }).strict().safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const repo = await createVisualCheckpoints(c.env);
    return c.json({ run: await repo.initialize(parsed.data.videoId,parsed.data.fileKey,parsed.data.durationMs) });
  }
  if (action === "begin-object") {
    const parsed = visualIdentity.extend({ objectVersion:z.string().uuid(),index:z.number().int().min(0).max(599).optional() }).strict().safeParse(input);
    if (!parsed.success) return c.json({error:"INVALID_REQUEST"},400);
    if (c.env.TASK_SCHEDULER) await armMaintenance(c.env,Date.now()+3600_000);
    const repo=await createVisualCheckpoints(c.env);
    return c.json({accepted:await repo.beginObject(parsed.data.videoId,parsed.data.runId,parsed.data.objectVersion,parsed.data.index)});
  }
  if (action === "publish") {
    const parsed = visualIdentity.extend({ index:z.number().int().min(0).max(599), frameCount:z.number().int().min(0).max(60),objectVersion:z.string().uuid() }).strict().safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const repo = await createVisualCheckpoints(c.env);
    return c.json(await repo.publishChunk(parsed.data.videoId,parsed.data.runId,parsed.data.index,parsed.data.frameCount,parsed.data.objectVersion));
  }
  if (action === "failure") {
    const parsed = visualIdentity.extend({ index:z.number().int().min(0).max(599).optional() }).strict().safeParse(input);
    if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
    const repo = await createVisualCheckpoints(c.env);
    await repo.failure(parsed.data.videoId,parsed.data.runId,parsed.data.index);
    return c.json({ accepted:true });
  }
  if (action === "ready") {
    const parsed=visualIdentity.extend({objectVersion:z.string().uuid()}).strict().safeParse(input);
    if (!parsed.success) return c.json({error:"INVALID_REQUEST"},400);
    const repo=await createVisualCheckpoints(c.env);
    const accepted=await repo.ready(parsed.data.videoId,parsed.data.runId,parsed.data.objectVersion);
    return c.json({accepted,objectVersion:accepted ? (await repo.load(parsed.data.videoId,parsed.data.runId))?.publicationVersion ?? null : null});
  }
  const parsed = visualIdentity.safeParse(input);
  if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
  const repo = await createVisualCheckpoints(c.env);
  if (action === "pending") return c.json({ indices:await repo.pending(parsed.data.runId) });
  if (action === "chunks") return c.json({ chunks:await repo.chunks(parsed.data.videoId,parsed.data.runId) });
  return c.json({error:"NOT_FOUND"},404);
});


workerInternalRoutes.use("/reindex/*",bodyLimit({maxSize:8192,onError:c=>c.json({error:"BODY_TOO_LARGE"},413)}));
workerInternalRoutes.post("/reindex/page",async c=>{
  c.header("Cache-Control","no-store");
  const body=await c.req.text();
  if (!await verifyWorkerRequest(c.req.raw, workerSecrets(c.env),body)) return c.json({error:"UNAUTHORIZED"},401);
  let input:unknown;
  try {input=JSON.parse(body);} catch {return c.json({error:"INVALID_REQUEST"},400);}
  const parsed=z.object({afterId:z.number().int().nonnegative().safe(),dimensions:z.union([z.literal(768),z.literal(1536)]),
    profile:z.enum(["openai","embeddinggemma2"]),model:z.string().min(1).max(256)}).strict().safeParse(input);
  if (!parsed.success) return c.json({error:"INVALID_REQUEST"},400);
  try {return c.json({ids:await readWorkerReindexPage(c.env,parsed.data)});}
  catch {return c.json({error:"INDEX_NOT_READY"},503);}
});

const accountDeletionRequest=lease.extend({userId:z.string().min(1).max(128)}).strict();
workerInternalRoutes.use('/account-delete/*',bodyLimit({maxSize:8192,onError:c=>c.json({error:'BODY_TOO_LARGE'},413)}));
workerInternalRoutes.post('/account-delete/step',async c=>{
 c.header('Cache-Control','no-store');const body=await c.req.text();
 if(!await verifyWorkerRequest(c.req.raw, workerSecrets(c.env),body))return c.json({error:'UNAUTHORIZED'},401);
 let value:unknown;try{value=JSON.parse(body);}catch{return c.json({error:'INVALID_REQUEST'},400);}
 const parsed=accountDeletionRequest.safeParse(value);if(!parsed.success)return c.json({error:'INVALID_REQUEST'},400);
 const {stepWorkerAccountDeletion}=await import('../../persistence/factory');
 // Persisted storage/vector cleanup must retain a wake-up even if a response is lost.
 await armMaintenance(c.env,Date.now()+1000);
 return c.json(await stepWorkerAccountDeletion(c.env,parsed.data));
});


// The Python worker uses its existing signed channel; inference credentials stay
// in the Worker AI binding. Reject drift before generating any vectors.
workerInternalRoutes.use("/embeddings/*", bodyLimit({ maxSize: 1_900_000, onError: c => c.json({ error: "BODY_TOO_LARGE" }, 413) }));
workerInternalRoutes.post("/embeddings/generate", async c => {
  c.header("Cache-Control", "no-store");
  const body = await c.req.text();
  if (!await verifyWorkerRequest(c.req.raw, workerSecrets(c.env), body)) return c.json({ error: "UNAUTHORIZED" }, 401);
  let input: unknown;
  try { input = JSON.parse(body); } catch { return c.json({ error: "INVALID_REQUEST" }, 400); }
  const parsed = z.object({
    model: z.literal("@cf/google/embeddinggemma-2"), profile: z.literal("embeddinggemma2"), dimensions: z.literal(768),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    inputType: z.enum(["query", "document"]), texts: z.array(z.string().min(1).max(16_000)).min(1).max(32),
  }).strict().safeParse(input);
  if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
  try {
    const config = resolveEmbeddingConfig(c.env);
    if (config.provider !== "workers-ai" || config.model !== parsed.data.model || config.profile !== parsed.data.profile || await embeddingFingerprint(config) !== parsed.data.fingerprint) {
      return c.json({ error: "EMBEDDING_CONFIG_MISMATCH" }, 409);
    }
    const embeddings = await embedTexts(c.env, parsed.data.texts, parsed.data.inputType, c.req.raw.signal);
    return c.json({ model: config.model, profile: config.profile, dimensions: 768, fingerprint: await embeddingFingerprint(config), embeddings });
  } catch {
    return c.json({ error: "EMBEDDING_UNAVAILABLE" }, 503);
  }
});

// The media worker sends bounded MP3 chunks over the existing signed channel.
// Raw audio and provider errors must never be logged or persisted here.
workerInternalRoutes.use("/audio/*", bodyLimit({ maxSize: 4_100_000, onError: c => c.json({ error: "BODY_TOO_LARGE" }, 413) }));
workerInternalRoutes.post("/audio/transcribe", async c => {
  c.header("Cache-Control", "no-store");
  const body = await c.req.text();
  if (!await verifyWorkerRequest(c.req.raw, workerSecrets(c.env), body)) return c.json({ error: "UNAUTHORIZED" }, 401);
  let input: unknown;
  try { input = JSON.parse(body); } catch { return c.json({ error: "INVALID_REQUEST" }, 400); }
  const parsed = transcriptionAudioRequest.safeParse(input);
  if (!parsed.success) return c.json({ error: "INVALID_REQUEST" }, 400);
  try {
    const segments = await transcribeWorkersAi(c.env.AI, parsed.data, c.req.raw.signal);
    return c.json({ model: WORKERS_AI_TRANSCRIPTION_MODEL, segments });
  } catch {
    return c.json({ error: "TRANSCRIPTION_UNAVAILABLE" }, 503);
  }
});
