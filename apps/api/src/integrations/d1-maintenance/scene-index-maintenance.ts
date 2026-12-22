import type { SceneMaintenanceOptions } from "../../features/maintenance/ports";
import { createD1SceneIndexTaskRepository } from "../../persistence/d1/scene-index-tasks";
import { synchronizeD1SceneIndex, type SceneIndexes } from "./scene-index-sync";
import { reconcileMissingSceneVectors } from "./scene-index-reconciliation";

/**
 * reconcileObsolete checks every live upsert against current scenes, so one call
 * reads about five rows per indexed scene. Completed upserts only become
 * obsolete when scenes change, and every scene change goes through index tasks;
 * so a sweep reconciles only after it completed a task. The daily cron runs the
 * full check before syncing to catch anything outside that path. Leftover
 * vectors never surface in search because D1 stays authoritative.
 */
export async function maintainD1SceneIndex(database: D1Database, indexes: SceneIndexes, activeDimensions: 768 | 1536 = 1536, fingerprint?: string, options: SceneMaintenanceOptions = {}) {
  const tasks = createD1SceneIndexTaskRepository(database);
  const full = options.reconcileObsolete === "always";
  let reconciled = full ? await tasks.reconcileObsolete() : 0;
  // A single shared scheduler must drain bulk imports without serializing all
  // provider round trips. Keep both the page and in-flight work bounded; the
  // atomic task claim still fences concurrent workers and expired leases.
  const result = await synchronizeD1SceneIndex(database, indexes, 80, { concurrency: 8, fingerprint });
  if (!full && result.completed > 0) reconciled = await tasks.reconcileObsolete();
  const index = indexes[activeDimensions];
  const verification = index ? await reconcileMissingSceneVectors(database, index, activeDimensions) : { verified: 0, repairQueued: 0 };
  return { ...result, reconciled, ...verification };
}
