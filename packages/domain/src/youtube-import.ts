import { isUsableSubscriptionStatus, type PlanCode } from "./billing-catalog";

/**
 * Who pays TranscriptAPI for YouTube caption imports (#2174).
 *
 * - `user`: the historical behavior. The worker uses an operator override key when one is
 *   configured, otherwise the importing user's saved key. No import allowance applies.
 * - `operator`: VideoQ's key only. Saved user keys are ignored, and each import consumes a
 *   monthly allowance. Switch on the announced effective date (Civil Code art. 548-4).
 *
 * Unset or unknown values keep `user`, so deploying this code changes nothing until the
 * operator opts in.
 */
export type YoutubeImportFunding = "user" | "operator";

export function youtubeImportFunding(value: string | undefined | null): YoutubeImportFunding {
  return value?.trim() === "operator" ? "operator" : "user";
}

/** Which allowance an import consumes. `public` is reserved for public courses (#2175). */
export type YoutubeImportAllowance = "plan" | "public";

/** Monthly YouTube imports per plan while `operator` funding is on. Approved 2026-12-22 (#2196); revisit after 1–2 months of real usage. */
export const YOUTUBE_IMPORT_MONTHLY_LIMITS: Record<PlanCode, number> = {
  free: 5,
  basic: 50,
  pro: 300,
};

/** The paid limit applies only while the subscription is usable, as with other entitlements. */
export function youtubeImportMonthlyLimit(planCode: string, subscriptionStatus: string | null): number {
  if ((planCode === "pro" || planCode === "basic") && isUsableSubscriptionStatus(subscriptionStatus)) {
    return YOUTUBE_IMPORT_MONTHLY_LIMITS[planCode];
  }
  return YOUTUBE_IMPORT_MONTHLY_LIMITS.free;
}

/**
 * The monthly import limit for an account, or null for no personal limit (#2196).
 * Administrators and accounts whose allowances an operator set by hand (`quota_source = 'admin'`)
 * build courses for VideoQ itself; the operator-wide daily and monthly caps still apply to them.
 */
export function youtubeImportLimitFor(account: {
  planCode: string;
  subscriptionStatus: string | null;
  role: string;
  quotaSource: string;
}): number | null {
  if (account.role === "admin" || account.quotaSource === "admin") return null;
  return youtubeImportMonthlyLimit(account.planCode, account.subscriptionStatus);
}

/** Monthly usage resets on the first day of each month in UTC, like the other allowances. */
export function youtubeImportPeriodStart(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

/** Start of the current UTC day, for the operator-wide daily cap. */
export function youtubeImportDayStart(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

/** Operator-wide caps; `null` means no cap. Invalid values fail closed to zero. */
export type YoutubeImportGlobalCaps = { daily: number | null; monthly: number | null };

function capValue(value: string | undefined): number | null {
  const text = value?.trim();
  if (!text) return null;
  if (!/^\d+$/.test(text)) return 0;
  const parsed = Number(text);
  return Number.isSafeInteger(parsed) ? parsed : 0;
}

export function youtubeImportGlobalCaps(env: {
  YOUTUBE_IMPORT_GLOBAL_DAILY_LIMIT?: string;
  YOUTUBE_IMPORT_GLOBAL_MONTHLY_LIMIT?: string;
}): YoutubeImportGlobalCaps {
  return {
    daily: capValue(env.YOUTUBE_IMPORT_GLOBAL_DAILY_LIMIT),
    monthly: capValue(env.YOUTUBE_IMPORT_GLOBAL_MONTHLY_LIMIT),
  };
}

export type YoutubeImportDecision =
  | { allowed: true }
  | { allowed: false; reason: "user_limit" | "global_daily" | "global_monthly" };

/** Pure admission rule; counts include the import being requested only after it is admitted. */
export function youtubeImportDecision(input: {
  usedThisMonth: number;
  limit: number;
  globalToday: number;
  globalThisMonth: number;
  caps: YoutubeImportGlobalCaps;
}): YoutubeImportDecision {
  if (input.caps.daily !== null && input.globalToday >= input.caps.daily) return { allowed: false, reason: "global_daily" };
  if (input.caps.monthly !== null && input.globalThisMonth >= input.caps.monthly) return { allowed: false, reason: "global_monthly" };
  if (input.usedThisMonth >= input.limit) return { allowed: false, reason: "user_limit" };
  return { allowed: true };
}

/** Cached captions are reused while younger than this (#2174 §6.1-2). */
export const YOUTUBE_TRANSCRIPT_CACHE_TTL_DAYS = 30;
