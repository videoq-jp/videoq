import { assertEmbeddingFingerprint } from "../../lib/embedding-contract";
import { validateSceneSearchLimit, SceneCandidateRanking, sceneCandidateCurrent, sceneOwnerVisible } from '../../domain/search/scene-retrieval';
import { learningVideoAllowed } from '../../domain/media/media-eligibility';
import { mediaDrizzleLogic } from '../media-eligibility-sql';
import { sceneVisibilityDrizzleLogic } from '../scene-retrieval-policy-sql';
import type {D1Database} from "@cloudflare/workers-types";
import { CloudflareVectorize } from "@videoq-jp/langchainjs-cloudflare";
import type { Vectorize, VectorizeVectorMetadataFilter } from "@cloudflare/workers-types";
import type { EmbeddingsInterface } from "@langchain/core/embeddings";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { createD1Connection } from "../../db/d1/connection";
import { scenes, videos, users, sceneIndexRuns } from "../../db/schema/sqlite";
import type { SceneSearchRepository } from "../contracts/scene-search";

/** Preserve scope across provider limits: <=100 list values and normalized bytes.
 * The service normalizes integer values/spacing before its 2048-byte check;
 * compact JS JSON alone undercounts that representation. Keep explicit headroom.
 */
function filters(userId: string, videoIds: readonly number[]): VectorizeVectorMetadataFilter[] {
  const result: VectorizeVectorMetadataFilter[] = [];
  let ids: number[] = [];
  const filter = (values: number[]) => ({ user_id: userId, video_id: { $in: values } });
  const quotedOwner = JSON.stringify(userId).replace(/[^\x20-\x7e]/g, character =>
    "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"));
  const bytes = (values: number[]) => new TextEncoder().encode(
    `{"user_id": ${quotedOwner}, "video_id": {"$in": [${values.map(id => `${id}.0`).join(", ")}]}}`,
  ).length;
  const budget = 1536; // Below the observed service ceiling, including normalization margin.
  for (const id of new Set(videoIds)) {
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Invalid video ID");
    if (ids.length >= 100 || bytes([...ids, id]) >= budget) {
      if (!ids.length) throw new Error("Vectorize scope exceeds the metadata filter size limit");
      result.push(filter(ids));
      ids = [];
    }
    ids.push(id);
    if (bytes(ids) >= budget) throw new Error("Vectorize scope exceeds the metadata filter size limit");
  }
  if (ids.length) result.push(filter(ids));
  return result;
}

export function createD1SceneSearchRepository(
  database: D1Database,
  index: Vectorize,
  dimensions: 768 | 1536,
  fingerprint?: string,
): SceneSearchRepository {
  const db = createD1Connection(database);
  // Search receives an already-generated embedding; never change the existing model.
  const embeddings: EmbeddingsInterface = {
    embedQuery: () => Promise.reject(new Error("Use the shared embedding generator")),
    embedDocuments: () => Promise.reject(new Error("Use the scene index synchronizer")),
  };
  const store = new CloudflareVectorize(embeddings, { binding: index });
  return {
    async search({ queryEmbedding, userId, videoIds, limit }) {
      validateSceneSearchLimit(limit);
      if (queryEmbedding.length !== dimensions ||
          !queryEmbedding.every(value => Number.isFinite(value) && Number.isFinite(Math.fround(value))) ||
          !queryEmbedding.some(value => Math.fround(value) !== 0)) throw new Error("Invalid query embedding");
      const selections = filters(userId, videoIds);
      if (!selections.length) return [];
      if (fingerprint) {
        for (let offset = 0; offset < videoIds.length; offset += 80) {
        const provenance = await db.selectDistinct({ fingerprint: sceneIndexRuns.embeddingFingerprint })
          .from(scenes).innerJoin(videos, eq(videos.id, scenes.videoId))
          .leftJoin(sceneIndexRuns, and(eq(sceneIndexRuns.id, scenes.revision), eq(sceneIndexRuns.videoId, scenes.videoId), eq(sceneIndexRuns.dimensions, scenes.dimensions), eq(sceneIndexRuns.userId, videos.userId)))
          .where(and(eq(videos.userId, userId), inArray(scenes.videoId, videoIds.slice(offset, offset + 80)), eq(scenes.dimensions, dimensions)));
        for (const row of provenance) assertEmbeddingFingerprint(row.fingerprint, fingerprint);
        }
      }
      const candidates = new SceneCandidateRanking();
      for (const filter of selections) {
        const matches = await store.similaritySearchVectorWithScore(queryEmbedding, 50, { filter, returnMetadata: "all", returnValues: false });
        for (const [document, score] of matches) {
          const { scene_id: id, revision } = document.metadata;
          if (typeof id !== "string" || typeof revision !== "string" || !Number.isFinite(score)) continue;
          // The library exposes the physical match ID separately from untrusted metadata.
          const vectorId = document.id;
          candidates.add({ score, revision, sceneId: id, vectorId });
        }
      }
      const allowedVideos = new Set(videoIds);
      const ranked = candidates.ranked();
      const result = [];
      // Stay below D1's SQL bind limit, including the fixed scope parameters.
      for (let offset = 0; offset < ranked.length && result.length < limit; offset += 50) {
        const chunk = ranked.slice(offset, offset + 50);
        const rows = await db.select({
          id: scenes.id, revision: scenes.revision, vectorId: scenes.vectorId, content: scenes.content,
          videoId: scenes.videoId, videoTitle: videos.title, startTime: scenes.startTime,
          endTime: scenes.endTime, evidenceType: scenes.evidenceType,
        }).from(scenes).innerJoin(videos, eq(scenes.videoId, videos.id))
          .innerJoin(users, eq(videos.userId, users.id))
          .leftJoin(sceneIndexRuns, and(eq(sceneIndexRuns.id, scenes.revision), eq(sceneIndexRuns.videoId, scenes.videoId), eq(sceneIndexRuns.dimensions, scenes.dimensions), eq(sceneIndexRuns.userId, videos.userId))).where(and(
            fingerprint ? eq(sceneIndexRuns.embeddingFingerprint, fingerprint) : undefined,
            inArray(scenes.id, chunk.map(candidate => candidate.sceneId)), eq(scenes.dimensions, dimensions),
            sceneOwnerVisible({ mediaAllowed: learningVideoAllowed(eq(videos.userId, userId), videos.status, mediaDrizzleLogic),
              notDeactivated: isNull(users.deactivatedAt), notBanned: sql`${users.banned} IS NOT TRUE`,
              expires: sql`julianday(${users.banExpires})`, now: sql`julianday('now')` }, sceneVisibilityDrizzleLogic),
          ));
        const byId = new Map(rows.map(row => [row.id, row]));
        for (const candidate of chunk) {
          const row = byId.get(candidate.sceneId);
          if (!row || !sceneCandidateCurrent(row, candidate, allowedVideos)) continue;
          const { id: _id, revision: _revision, vectorId: _vectorId, ...hit } = row;
          // Vectorize indexes use the cosine metric: the score is already a similarity.
          result.push({ ...hit, relevance: candidate.score });
          if (result.length === limit) break;
        }
      }
      return result;
    },
  };
}
