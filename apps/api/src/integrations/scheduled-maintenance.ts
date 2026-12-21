import { pruneMcpIdempotencyRecords } from './mcp-idempotency';
import { ABANDONED_UPLOAD_MS } from '../features/maintenance/upload-reconcile-service';
import { applicationTrafficPaused } from "../lib/migration-traffic";
import { maintainSceneIndex, maintainVisualObjects } from "./worker-maintenance";
import { pruneLtiAudit } from '../features/lti/audit-retention';
import { pruneLtiCredentials } from "../features/lti/store";
import {
  EXTERNAL_TASK_LEASE_MS,
  getExternalTaskHealth,
  pruneDeliveryHistory,
} from "../repositories/external-task-repository";
import { failInvitationsWithoutLiveDelivery } from "../repositories/course-invitation-repository";
import type { MaintenanceWindows } from "../repositories/maintenance-schedule-repository";
import type { Bindings } from "../types/bindings";
import {
  processExternalTasks,
} from "../lib/external-tasks";
import { reconcileAbandonedUploads } from "../lib/upload-reconcile";
import { pruneConversations } from "../repositories/conversation-repository";
import { refreshMaintenanceSchedule } from "../lib/task-scheduler";

import * as workflow from '../features/maintenance/service';
import { refreshYoutubeDescriptions } from './youtube-description-refresh';
import { publicCourseService } from './public-courses';
import { observeOperationalPolicy } from './operational-policy/observe';
import type { MaintenanceDependencies } from '../features/maintenance/ports';
const { INVITATION_QUEUED_STALE_MS } = workflow;
export { RETENTION_CRON, INVITATION_QUEUED_STALE_MS } from '../features/maintenance/service';
export const MAINTENANCE_WINDOWS: MaintenanceWindows = {
  leaseMs: EXTERNAL_TASK_LEASE_MS, abandonedUploadMs: ABANDONED_UPLOAD_MS,
  staleInvitationMs: INVITATION_QUEUED_STALE_MS,
};
function dependencies(env: Bindings): MaintenanceDependencies {
  return {
    get paused() { return applicationTrafficPaused(env); },
    recoverTasks: () => processExternalTasks(env, { limit: 50, arm: false }),
    maintainScenes: options => maintainSceneIndex(env, options), maintainVisuals: () => maintainVisualObjects(env),
    reconcileUploads: () => reconcileAbandonedUploads(env),
    failInvitations: (now, grace) => failInvitationsWithoutLiveDelivery(env, now, grace),
    observePolicy: now => observeOperationalPolicy(env, now),
    health: () => getExternalTaskHealth(env), pruneHistory: () => pruneDeliveryHistory(env),
    pruneIdempotency: () => pruneMcpIdempotencyRecords(env), pruneConversations: () => pruneConversations(env),
    pruneCredentials: () => pruneLtiCredentials(env), pruneAudit: now => pruneLtiAudit(env, now),
    refreshYoutubeDescriptions: now => refreshYoutubeDescriptions(env, now),
    recheckPublicCourses: async () => {
      const service = await publicCourseService(env);
      // Expire verifications first so the re-check computes tiers without them (#2202).
      const expired = await service.expireChannelVerifications();
      // Refresh or clear old YouTube metadata before the re-check relies on it (#2203).
      const metadata = await service.refreshStoredMetadata();
      return { ...await service.recheckPublished(), ...expired, ...metadata };
    },
    refresh: progressed => refreshMaintenanceSchedule(env, progressed),
    report: (event, results, failed) => { const message = JSON.stringify({ event, ...results }); if (failed) console.error(message); else console.log(message); },
  };
}
export function runMaintenanceSweep(env: Bindings, now = new Date()) {
  return workflow.runMaintenanceSweep(dependencies(env), now);
}
export function runScheduledMaintenance(env: Bindings, cron: string, now = new Date()) {
  return workflow.runScheduledMaintenance(dependencies(env), cron, now);
}

/** The daily retention run, for hosts that must not know the feature's cron expression. */
export function runRetentionMaintenance(env: Bindings, now = new Date()) {
  return runScheduledMaintenance(env, workflow.RETENTION_CRON, now);
}
