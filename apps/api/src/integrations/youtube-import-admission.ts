import {
  youtubeImportDayStart,
  youtubeImportFunding,
  youtubeImportGlobalCaps,
  youtubeImportMonthlyLimit,
  youtubeImportPeriodStart,
  type YoutubeImportAllowance,
} from '@videoq/domain/youtube-import';
import { createYoutubeImportRepository } from '../persistence/factory';
import type { Bindings } from '../types/bindings';

export type YoutubeImportAdmission =
  | { admitted: true; release(): Promise<void> }
  | { admitted: false; reason: 'user_limit' | 'global_daily' | 'global_monthly' };

const NOTHING_TO_RELEASE = (): Promise<void> => Promise.resolve();

/**
 * Admit one YouTube import against the monthly allowance (#2174).
 * Under `user` funding nothing is recorded, preserving the historical behavior.
 */
export async function admitYoutubeImport(
  env: Bindings,
  userId: string,
  youtubeVideoId: string,
  allowance: YoutubeImportAllowance = 'plan',
  now = new Date(),
): Promise<YoutubeImportAdmission> {
  if (youtubeImportFunding(env.YOUTUBE_IMPORT_FUNDING) !== 'operator') {
    return { admitted: true, release: NOTHING_TO_RELEASE };
  }
  const repository = await createYoutubeImportRepository(env);
  const plan = await repository.plan(userId);
  const limit = plan ? youtubeImportMonthlyLimit(plan.planCode, plan.subscriptionStatus) : 0;
  const result = await repository.reserve({
    userId, youtubeVideoId, allowance, limit,
    periodStart: youtubeImportPeriodStart(now),
    dayStart: youtubeImportDayStart(now),
    caps: youtubeImportGlobalCaps(env),
  });
  if ('refused' in result) return { admitted: false, reason: result.refused };
  return { admitted: true, release: () => repository.release(result.id) };
}

export type YoutubeImportStatus =
  | { funding: 'user' }
  | { funding: 'operator'; used: number; limit: number; periodStart: string };

/** The current user's allowance, for the settings and import screens. */
export async function youtubeImportStatus(env: Bindings, userId: string, now = new Date()): Promise<YoutubeImportStatus> {
  if (youtubeImportFunding(env.YOUTUBE_IMPORT_FUNDING) !== 'operator') return { funding: 'user' };
  const repository = await createYoutubeImportRepository(env);
  const plan = await repository.plan(userId);
  const periodStart = youtubeImportPeriodStart(now);
  return {
    funding: 'operator',
    used: await repository.used(userId, 'plan', periodStart),
    limit: plan ? youtubeImportMonthlyLimit(plan.planCode, plan.subscriptionStatus) : 0,
    periodStart,
  };
}
