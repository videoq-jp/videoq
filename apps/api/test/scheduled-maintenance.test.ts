import { INVITATION_QUEUED_STALE_MS, RETENTION_CRON } from '../src/features/maintenance/service';
import { inspect } from "node:util";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as persistence from "../src/integrations/worker-maintenance";
import * as materials from "../src/features/lti/materials-sync";

const tasks = vi.hoisted(() => ({ processExternalTasks: vi.fn() }));
const uploads = vi.hoisted(() => ({
  reconcileAbandonedUploads: vi.fn(),
  ABANDONED_UPLOAD_MS: 2 * 60 * 60 * 1000,
}));
const repository = vi.hoisted(() => ({
  getExternalTaskHealth: vi.fn(),
  pruneDeliveryHistory: vi.fn(),
  EXTERNAL_TASK_LEASE_MS: 5 * 60 * 1000,
}));
const invitations = vi.hoisted(() => ({ failInvitationsWithoutLiveDelivery: vi.fn() }));
const mcpIdempotency = vi.hoisted(() => ({ pruneMcpIdempotencyRecords: vi.fn() }));
const conversations = vi.hoisted(() => ({ pruneConversations: vi.fn() }));
const audit = vi.hoisted(() => ({ pruneLtiAudit: vi.fn() }));
const youtube = vi.hoisted(() => ({ refreshYoutubeDescriptions: vi.fn() }));
const lti = vi.hoisted(() => ({ pruneLtiCredentials: vi.fn() }));
const scheduler = vi.hoisted(() => ({ refreshMaintenanceSchedule: vi.fn() }));
const publicCourses = vi.hoisted(() => ({
  expireChannelVerifications: vi.fn(async () => ({ expiredOwners: 0 })),
  refreshStoredMetadata: vi.fn(async () => ({ metadataRefreshed: 0, metadataCleared: 0 })),
  recheckPublished: vi.fn(async () => ({ checked: 0, unpublished: 0 })),
}));

vi.mock("../src/lib/external-tasks", () => tasks);
vi.mock("../src/lib/upload-reconcile", () => uploads);
vi.mock("../src/repositories/external-task-repository", () => repository);
vi.mock("../src/repositories/course-invitation-repository", () => invitations);
vi.mock("../src/integrations/mcp-idempotency", () => mcpIdempotency);
vi.mock("../src/lib/task-scheduler", () => scheduler);
vi.mock("../src/features/lti/store", () => lti);
vi.mock("../src/integrations/youtube-description-refresh", () => youtube);
vi.mock("../src/features/lti/audit-retention", () => audit);
vi.mock("../src/repositories/conversation-repository", () => conversations);
vi.mock("../src/integrations/public-courses", () => ({ publicCourseService: async () => publicCourses }));

import { MAINTENANCE_WINDOWS, runMaintenanceSweep, runScheduledMaintenance } from "../src/lib/scheduled-maintenance";

const env = {} as never;

beforeEach(() => {
  vi.clearAllMocks();
  tasks.processExternalTasks.mockResolvedValue({
    claimed: 0,
    completed: 0,
    failed: 0,
    dead: 0,
  });
  uploads.reconcileAbandonedUploads.mockResolvedValue({
    scanned: 0,
    released: 0,
    releasedBytes: 0,
    errors: 0,
  });
  repository.getExternalTaskHealth.mockResolvedValue({
    pending: 0,
    dead: 0,
    oldestPendingSeconds: null,
  });
  repository.pruneDeliveryHistory.mockResolvedValue({
    externalTasks: 0,
    jobExecutions: 0,
  });
  invitations.failInvitationsWithoutLiveDelivery.mockResolvedValue({ failed: 0 });
  mcpIdempotency.pruneMcpIdempotencyRecords.mockResolvedValue({ deleted: 0 });
  scheduler.refreshMaintenanceSchedule.mockResolvedValue(undefined);
  conversations.pruneConversations.mockResolvedValue(0);
  lti.pruneLtiCredentials.mockResolvedValue(undefined);
  audit.pruneLtiAudit.mockResolvedValue({ enabled: false, backlog: false });
});

describe("maintenance sweep", () => {
  it.each(["error", "string"])("redacts rejected scene-index diagnostics from logs and propagated errors (%s)", async kind => {
    const canary = "synthetic-private-scene-token-and-SQL-parameters";
    const reason = kind === "error" ? new Error(canary, { cause: new Error(canary) }) : canary;
    const maintain = vi.spyOn(persistence, "maintainSceneIndex").mockRejectedValueOnce(reason);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const failure = await runMaintenanceSweep(env).catch(error => error);
      expect(failure).toBeInstanceOf(AggregateError);
      expect(log).toHaveBeenCalled();
      expect(JSON.stringify(log.mock.calls)).not.toContain(canary);
      expect(inspect(failure, { depth: 10 })).not.toContain(canary);
      expect(uploads.reconcileAbandonedUploads).toHaveBeenCalledOnce();
    } finally { maintain.mockRestore(); log.mockRestore(); }
  });

  it("片方が失敗しても全ての回復処理がsettleするまで待つ", async () => {
    tasks.processExternalTasks.mockRejectedValue(new Error("db unavailable"));

    await expect(runMaintenanceSweep(env)).rejects.toBeInstanceOf(AggregateError);

    expect(uploads.reconcileAbandonedUploads).toHaveBeenCalledOnce();
    expect(repository.getExternalTaskHealth).toHaveBeenCalledOnce();
  });

  it("配送タスクが尽きた招待を失敗として回収する", async () => {
    const now = new Date("2026-08-22T09:00:00.000Z");
    invitations.failInvitationsWithoutLiveDelivery.mockResolvedValue({ failed: 2 });

    await runMaintenanceSweep(env, now);

    expect(invitations.failInvitationsWithoutLiveDelivery).toHaveBeenCalledWith(
      env,
      now,
      INVITATION_QUEUED_STALE_MS,
    );
  });

  it("廃止した教材ポーリングを回さない", async () => {
    const sweep = vi.spyOn(materials, "sweepMaterials");
    try {
      await runMaintenanceSweep(env);
      expect(sweep).not.toHaveBeenCalled();
    } finally { sweep.mockRestore(); }
  });

  it("起床は呼び出し側が管理するので保険のアラームを張らない", async () => {
    await runMaintenanceSweep(env);

    expect(tasks.processExternalTasks).toHaveBeenCalledWith(env, {
      limit: 50,
      arm: false,
    });
  });

  it.each([
    ["外部タスクを掴んだ", { externalTasks: { claimed: 1 } }, true],
    ["放棄アップロードを解放した", { abandonedUploads: { released: 1 } }, true],
    ["滞留招待を倒した", { staleInvitations: { failed: 1 } }, true],
    ["何も対象が無かった", {}, false],
  ])("進捗判定: %s", async (_label, overrides, expected) => {
    const patch = overrides as Record<string, Record<string, number>>;
    if (patch.externalTasks) {
      tasks.processExternalTasks.mockResolvedValue({
        claimed: 0,
        completed: 0,
        failed: 0,
        dead: 0,
        ...patch.externalTasks,
      });
    }
    if (patch.abandonedUploads) {
      uploads.reconcileAbandonedUploads.mockResolvedValue({
        scanned: 0,
        released: 0,
        releasedBytes: 0,
        errors: 0,
        ...patch.abandonedUploads,
      });
    }
    if (patch.staleInvitations) {
      invitations.failInvitationsWithoutLiveDelivery.mockResolvedValue(
        patch.staleInvitations,
      );
    }

    await expect(runMaintenanceSweep(env)).resolves.toEqual({ progressed: expected });
  });
});

describe("maintenance windows", () => {
  it("回復側の閾値と起床時刻の計算に同じ値を使う", () => {
    expect(MAINTENANCE_WINDOWS).toEqual({
      leaseMs: repository.EXTERNAL_TASK_LEASE_MS,
      abandonedUploadMs: uploads.ABANDONED_UPLOAD_MS,
      staleInvitationMs: INVITATION_QUEUED_STALE_MS,
    });
  });
});

describe("scheduled maintenance", () => {
  it("redacts retention failures through the outer aggregate and still refreshes the alarm", async () => {
    const canary = "synthetic-private-retention-SQL-token";
    repository.pruneDeliveryHistory.mockRejectedValueOnce(new Error(canary, { cause: new Error(canary) }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const failure = await runScheduledMaintenance(env, RETENTION_CRON).catch(error => error);
      expect(failure).toBeInstanceOf(AggregateError);
      expect(JSON.stringify(log.mock.calls)).not.toContain(canary);
      expect(inspect(failure, { depth: 10 })).not.toContain(canary);
      expect(scheduler.refreshMaintenanceSchedule).toHaveBeenCalledWith(env, false);
    } finally { log.mockRestore(); }
  });

  it("does not propagate alarm-refresh driver details", async () => {
    const canary = "synthetic-private-alarm-SQL-token";
    scheduler.refreshMaintenanceSchedule.mockRejectedValueOnce(new Error(canary, { cause: new Error(canary) }));
    const failure = await runScheduledMaintenance(env, RETENTION_CRON).catch(error => error);
    expect(failure).toBeInstanceOf(Error);
    expect(inspect(failure, { depth: 10 })).not.toContain(canary);
    expect(repository.pruneDeliveryHistory).toHaveBeenCalledOnce();
    expect(tasks.processExternalTasks).toHaveBeenCalledOnce();
  });

  it("日次cronは掃除と回復のセーフティネットを両方走らせる", async () => {
    await runScheduledMaintenance(env, RETENTION_CRON);

    expect(repository.pruneDeliveryHistory).toHaveBeenCalledOnce();
    expect(mcpIdempotency.pruneMcpIdempotencyRecords).toHaveBeenCalledOnce();
    expect(audit.pruneLtiAudit).toHaveBeenCalledOnce();
    expect(youtube.refreshYoutubeDescriptions).toHaveBeenCalledOnce();
    expect(publicCourses.expireChannelVerifications).toHaveBeenCalledOnce();
    expect(publicCourses.refreshStoredMetadata).toHaveBeenCalledOnce();
    expect(publicCourses.recheckPublished).toHaveBeenCalledOnce();
    expect(tasks.processExternalTasks).toHaveBeenCalledOnce();
    expect(uploads.reconcileAbandonedUploads).toHaveBeenCalledOnce();
    expect(invitations.failInvitationsWithoutLiveDelivery).toHaveBeenCalledOnce();
  });

  it("不要ベクトルの全件照合は日次cronだけが求め、アラーム起床の回復では求めない", async () => {
    const maintain = vi.spyOn(persistence, "maintainSceneIndex").mockResolvedValue({} as never);
    await runMaintenanceSweep(env);
    expect(maintain).toHaveBeenLastCalledWith(env, {});
    await runScheduledMaintenance(env, RETENTION_CRON);
    expect(maintain).toHaveBeenLastCalledWith(env, { reconcileObsolete: "always" });
    maintain.mockRestore();
  });

  it("監査記録の保存期限処理にも同じ時計を渡す", async () => {
    const now = new Date("2026-11-06T00:00:00Z");
    await runScheduledMaintenance(env, RETENTION_CRON, now);
    expect(audit.pruneLtiAudit).toHaveBeenCalledWith(env, now);
  });

  it("監査記録の削除に失敗しても回復と次回アラームを維持する", async () => {
    audit.pruneLtiAudit.mockRejectedValue(new Error("audit cleanup unavailable"));
    await expect(runScheduledMaintenance(env, RETENTION_CRON)).rejects.toBeInstanceOf(AggregateError);
    expect(tasks.processExternalTasks).toHaveBeenCalledOnce();
    expect(scheduler.refreshMaintenanceSchedule).toHaveBeenCalledWith(env, false);
  });

  it("回復の結果をDOに渡して次回の起床時刻を張り直させる", async () => {
    invitations.failInvitationsWithoutLiveDelivery.mockResolvedValue({ failed: 1 });

    await runScheduledMaintenance(env, RETENTION_CRON);

    expect(scheduler.refreshMaintenanceSchedule).toHaveBeenCalledWith(env, true);
  });

  it("掃除が失敗しても回復とアラーム再設定は走る", async () => {
    repository.pruneDeliveryHistory.mockRejectedValue(new Error("db unavailable"));

    await expect(
      runScheduledMaintenance(env, RETENTION_CRON),
    ).rejects.toBeInstanceOf(AggregateError);

    expect(tasks.processExternalTasks).toHaveBeenCalledOnce();
    expect(scheduler.refreshMaintenanceSchedule).toHaveBeenCalledWith(env, false);
  });

  it("回復が失敗してもアラームは張り直す", async () => {
    tasks.processExternalTasks.mockRejectedValue(new Error("db unavailable"));

    await expect(
      runScheduledMaintenance(env, RETENTION_CRON),
    ).rejects.toBeInstanceOf(AggregateError);

    expect(repository.pruneDeliveryHistory).toHaveBeenCalledOnce();
    expect(scheduler.refreshMaintenanceSchedule).toHaveBeenCalledWith(env, false);
  });

  it("撤廃した5分cronを含め、未知のcronでは何も実行しない", async () => {
    for (const cron of ["*/5 * * * *", "0 * * * *", "0 0 * * *"]) {
      await expect(runScheduledMaintenance(env, cron)).rejects.toThrow(
        "Unknown scheduled maintenance cron",
      );
    }

    expect(tasks.processExternalTasks).not.toHaveBeenCalled();
    expect(uploads.reconcileAbandonedUploads).not.toHaveBeenCalled();
    expect(repository.pruneDeliveryHistory).not.toHaveBeenCalled();
    expect(scheduler.refreshMaintenanceSchedule).not.toHaveBeenCalled();
  });
});


describe("migration pause", () => {
  it("does not dispatch retention, recovery, observations or schedule queries", async () => {
    const paused = { MIGRATION_TRAFFIC_STATE: "paused" } as never;
    await expect(runMaintenanceSweep(paused)).resolves.toEqual({ progressed: false });
    await runScheduledMaintenance(paused, RETENTION_CRON);
    for (const group of [tasks, uploads, repository, invitations, mcpIdempotency, conversations, audit, lti, scheduler]) {
      for (const value of Object.values(group)) if (vi.isMockFunction(value)) expect(value).not.toHaveBeenCalled();
    }
  });
});
