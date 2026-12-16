import { applicationTrafficPaused } from "../lib/migration-traffic";
import { DurableObject } from "cloudflare:workers";
import {
  ARM_FLOOR_MS,
  chooseWakeup,
  earliestWakeup,
  nextIdleStrikes,
  sweepScope,
} from "../lib/task-scheduler";
import type { Bindings } from "../types/bindings";

const STRIKES_KEY = "idleStrikes";
const MATERIALS_STRIKES_KEY = "materialsIdleStrikes";
/**
 * 教材ポーリング以外（全体）の次の起床時刻。null は対象なし、未保存は不明。
 * 教材ポーリングだけで起きたときに、全体の回復処理を回すかの判断に使う。
 */
const GENERAL_DUE_KEY = "generalDueAt";

/**
 * 回復処理の起床係。単一インスタンスで「次に起きるべき時刻」だけを持つ。
 *
 * 5分ごとのポーリング cron を置き換える。回復対象が無い間はアラームを張らない
 * ため DB へのアクセスが完全に止まり、Neon がサスペンドできる。
 *
 * 期限は「全体」と「教材ポーリング」の二系統で持つ。教材ポーリングは 10〜30 秒
 * おきに期限が来るので、そのたびに全体の回復処理と起床時刻の再計算（シーン索引の
 * 全件走査を含む）を回すと、対象が無くても D1 の読み取り行数が膨らみ続ける。
 * 全体側の期限が来ていない起床では教材同期だけを回す。
 *
 * DB 層（pg / repositories）を動的に読むのは、Workers ランタイムテストの都合。
 * `test/workers/worker.ts` は app を経由しないため、静的 import にすると pg を
 * 解決できずテストファイルごと落ちる。本番では `src/index.ts` が同じバンドルで
 * pg を静的に読むので、遅延させても起動コストは変わらない。
 *
 * 非停止時に DB を使う `alarm` / `reschedule` 経路は、この runtime test では
 * 実行しない。停止中の経路と実際の alarm storage は runtime test で検証する。
 * 起床判断は application/maintenance-scheduling.ts の純粋関数に、クエリは
 * maintenance-schedule.integration.test.ts に分けて検証している。
 */
export class TaskScheduler extends DurableObject<Bindings> {
  /** armAt の呼び出しごとに進める。DB 問い合わせ中の予約を見落とさないため。 */
  private armEpoch = 0;

  /**
   * 遅くとも `atMs` までに一度起きる。既存アラームの方が早ければ何もしない
   * （最短時刻が常に勝つ）ので、呼び出し側は重複を気にしなくてよい。
   *
   * 呼び出し元は新しい回復対象を作った側なので、全体の回復処理を回す予約になる。
   */
  async armAt(atMs: number): Promise<void> {
    this.armEpoch += 1;
    const target = Math.max(atMs, Date.now() + ARM_FLOOR_MS);
    const generalDue = await this.ctx.storage.get<number | null>(GENERAL_DUE_KEY);
    if (generalDue !== undefined && (generalDue === null || generalDue > target)) {
      await this.ctx.storage.put(GENERAL_DUE_KEY, target);
    }
    const current = await this.ctx.storage.getAlarm();
    if (current !== null && current <= target) return;
    await this.ctx.storage.setAlarm(target);
  }

  /**
   * 回復処理の直後に、次回の起床時刻を DB から引き直す。日次 cron の
   * セーフティネットからも呼ばれる。
   */
  async reschedule(progressed: boolean): Promise<void> {
    await this.settle(progressed);
  }

  async alarm(): Promise<void> {
    if (applicationTrafficPaused(this.env)) {
      await this.ctx.storage.setAlarm(Date.now() + 60_000);
      return;
    }
    const generalDue = await this.ctx.storage.get<number | null>(GENERAL_DUE_KEY);
    const { runMaintenanceSweep, runMaterialsSweep } = await import("../lib/scheduled-maintenance");
    // 失敗時は DO のアラーム再試行に任せる。再試行が尽きても日次 cron が拾う。
    if (sweepScope(generalDue, Date.now()) === "materials") {
      const sweep = await runMaterialsSweep(this.env);
      await this.settleMaterials(sweep.progressed);
      return;
    }
    const sweep = await runMaintenanceSweep(this.env);
    await this.settle(sweep.progressed);
  }

  /**
   * 次の起床時刻を DB から決める。対象が残っていなければアラームを張らない。
   *
   * 回復できない行が残り続けると「起きる → 何もできない → すぐ起きる」の
   * 空振りループになり得るので、前に進まなかった回数に応じて最小間隔を広げる。
   *
   * DB への問い合わせ中は再入を止められない。その間に `armAt` が予約した起床を
   * 壊さないよう、ストレージ操作は問い合わせの後にまとめ、既存より後ろへ動かす
   * ことも消すこともしない。
   */
  private async settle(progressed: boolean): Promise<void> {
    if (applicationTrafficPaused(this.env)) {
      await this.armAt(Date.now() + 60_000);
      return;
    }
    const epoch = this.armEpoch;
    const [{ MAINTENANCE_WINDOWS }, schedule, { ltiMaterialsEnabled }] = await Promise.all([
      import("../lib/scheduled-maintenance"),
      import("../repositories/maintenance-schedule-repository"),
      import("../features/lti/config"),
    ]);
    const materialsEnabled = ltiMaterialsEnabled(this.env);
    const [general, materialsAt] = await Promise.all([
      // 全体の期限には教材ポーリングを含めない。教材側は軽い問い合わせで別に引く。
      schedule.getNextMaintenanceWakeup(this.env, MAINTENANCE_WINDOWS, false),
      schedule.getNextMaterialsWakeup(this.env, materialsEnabled),
    ]);

    // ここから先は await の合間に他のイベントを挟まない（input gate 内で完結）。
    const previous = (await this.ctx.storage.get<number>(STRIKES_KEY)) ?? 0;
    const now = Date.now();
    const nextAt = general.nextAt === null ? null : general.nextAt.getTime();
    const strikes = nextIdleStrikes({
      progressed,
      overdue: nextAt !== null && nextAt <= now,
      previous,
    });
    let generalDue = chooseWakeup({
      nextAt,
      nextFutureAt: general.nextFutureAt === null ? null : general.nextFutureAt.getTime(),
      pendingAlarm: null,
      strikes,
      now,
    });
    if (this.armEpoch !== epoch) {
      // 問い合わせ中に armAt が全体の起床を前倒ししていたら、それを残す。
      const armed = await this.ctx.storage.get<number | null>(GENERAL_DUE_KEY);
      generalDue = earliestWakeup(generalDue, armed ?? null);
    }

    if (nextAt === null) {
      await this.ctx.storage.delete(STRIKES_KEY);
    } else {
      await this.ctx.storage.put(STRIKES_KEY, strikes);
    }
    await this.ctx.storage.put(GENERAL_DUE_KEY, generalDue);
    await this.armMaterialsAndGeneral(materialsAt, generalDue, progressed, now);
  }

  /**
   * 教材ポーリングだけで起きた後の張り直し。全体側の期限は保存済みの値をそのまま使い、
   * 重い全体の期限計算はしない。
   */
  private async settleMaterials(progressed: boolean): Promise<void> {
    const { getNextMaterialsWakeup } = await import("../repositories/maintenance-schedule-repository");
    const { ltiMaterialsEnabled } = await import("../features/lti/config");
    const materialsAt = await getNextMaterialsWakeup(this.env, ltiMaterialsEnabled(this.env));

    // ここから先は await の合間に他のイベントを挟まない（input gate 内で完結）。
    const generalDue = await this.ctx.storage.get<number | null>(GENERAL_DUE_KEY);
    await this.armMaterialsAndGeneral(materialsAt, generalDue ?? null, progressed, Date.now());
  }

  private async armMaterialsAndGeneral(
    materialsAt: Date | null,
    generalDue: number | null,
    progressed: boolean,
    now: number,
  ): Promise<void> {
    const materialsNext = materialsAt === null ? null : materialsAt.getTime();
    const previous = (await this.ctx.storage.get<number>(MATERIALS_STRIKES_KEY)) ?? 0;
    const strikes = nextIdleStrikes({
      progressed,
      overdue: materialsNext !== null && materialsNext <= now,
      previous,
    });
    if (materialsNext === null) {
      await this.ctx.storage.delete(MATERIALS_STRIKES_KEY);
    } else {
      await this.ctx.storage.put(MATERIALS_STRIKES_KEY, strikes);
    }
    const materialsDue = chooseWakeup({
      nextAt: materialsNext,
      nextFutureAt: null,
      pendingAlarm: null,
      strikes,
      now,
    });
    const target = earliestWakeup(materialsDue, generalDue);
    if (target === null) return;
    const pendingAlarm = await this.ctx.storage.getAlarm();
    if (pendingAlarm !== null && pendingAlarm <= target) return;
    await this.ctx.storage.setAlarm(Math.max(target, now + ARM_FLOOR_MS));
  }
}
