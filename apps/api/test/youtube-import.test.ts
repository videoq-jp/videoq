import { describe, expect, it } from 'vitest';
import {
  YOUTUBE_IMPORT_MONTHLY_LIMITS,
  youtubeImportDayStart,
  youtubeImportDecision,
  youtubeImportFunding,
  youtubeImportGlobalCaps,
  youtubeImportMonthlyLimit,
  youtubeImportLimitFor,
  youtubeImportPeriodStart,
} from '@videoq/domain/youtube-import';
import { requestFeatures, stoppedFeatures } from '../src/lib/feature-kill-switch';
import { admitYoutubeImport, youtubeImportStatus } from '../src/integrations/youtube-import-admission';
import type { Bindings } from '../src/types/bindings';

describe('YouTube import funding (#2174)', () => {
  it('keeps user funding unless operator is set exactly', () => {
    expect(youtubeImportFunding(undefined)).toBe('user');
    expect(youtubeImportFunding('')).toBe('user');
    expect(youtubeImportFunding('Operator')).toBe('user');
    expect(youtubeImportFunding(' operator ')).toBe('operator');
  });

  it('uses the paid limit only for a usable subscription', () => {
    expect(youtubeImportMonthlyLimit('pro', 'active')).toBe(YOUTUBE_IMPORT_MONTHLY_LIMITS.pro);
    expect(youtubeImportMonthlyLimit('basic', 'trialing')).toBe(YOUTUBE_IMPORT_MONTHLY_LIMITS.basic);
    expect(youtubeImportMonthlyLimit('pro', 'canceled')).toBe(YOUTUBE_IMPORT_MONTHLY_LIMITS.free);
    expect(youtubeImportMonthlyLimit('free', null)).toBe(YOUTUBE_IMPORT_MONTHLY_LIMITS.free);
  });

  it('exempts administrators and hand-set allowances from the personal limit (#2196)', () => {
    const base = { planCode: 'basic', subscriptionStatus: 'active', role: 'user', quotaSource: 'plan' };
    expect(youtubeImportLimitFor(base)).toBe(YOUTUBE_IMPORT_MONTHLY_LIMITS.basic);
    expect(youtubeImportLimitFor({ ...base, role: 'admin' })).toBeNull();
    expect(youtubeImportLimitFor({ ...base, quotaSource: 'admin' })).toBeNull();
    expect(youtubeImportLimitFor({ ...base, planCode: 'free', subscriptionStatus: null })).toBe(YOUTUBE_IMPORT_MONTHLY_LIMITS.free);
  });

  it('resets monthly and daily windows in UTC', () => {
    const now = new Date('2026-12-31T23:30:00.000+09:00');
    expect(youtubeImportPeriodStart(now)).toBe('2026-12-01T00:00:00.000Z');
    expect(youtubeImportDayStart(now)).toBe('2026-12-31T00:00:00.000Z');
  });

  it('parses global caps and fails closed on invalid values', () => {
    expect(youtubeImportGlobalCaps({})).toEqual({ daily: null, monthly: null });
    expect(youtubeImportGlobalCaps({ YOUTUBE_IMPORT_GLOBAL_DAILY_LIMIT: '100', YOUTUBE_IMPORT_GLOBAL_MONTHLY_LIMIT: '2000' }))
      .toEqual({ daily: 100, monthly: 2000 });
    expect(youtubeImportGlobalCaps({ YOUTUBE_IMPORT_GLOBAL_DAILY_LIMIT: '-1', YOUTUBE_IMPORT_GLOBAL_MONTHLY_LIMIT: 'lots' }))
      .toEqual({ daily: 0, monthly: 0 });
  });

  it('checks the operator-wide caps before the personal allowance', () => {
    const base = { usedThisMonth: 0, limit: 5, globalToday: 0, globalThisMonth: 0, caps: { daily: 10, monthly: 100 } };
    expect(youtubeImportDecision(base)).toEqual({ allowed: true });
    expect(youtubeImportDecision({ ...base, usedThisMonth: 5 })).toEqual({ allowed: false, reason: 'user_limit' });
    expect(youtubeImportDecision({ ...base, usedThisMonth: 5, globalToday: 10 })).toEqual({ allowed: false, reason: 'global_daily' });
    expect(youtubeImportDecision({ ...base, globalThisMonth: 100 })).toEqual({ allowed: false, reason: 'global_monthly' });
  });

  it('admits without recording anything under user funding', async () => {
    const env = {} as Bindings;
    const admission = await admitYoutubeImport(env, 'owner', 'abcdefghijk');
    expect(admission.admitted).toBe(true);
    expect(await youtubeImportStatus(env, 'owner')).toEqual({ funding: 'user' });
  });
});

describe('youtube_import kill switch', () => {
  it('stops YouTube creation and manual retries only', () => {
    expect([...stoppedFeatures({ FEATURE_KILL_SWITCHES: 'youtube_import' })]).toEqual(['youtube_import']);
    expect(requestFeatures('POST', '/api/trpc/videos.createYoutube')).toEqual(new Set(['youtube_import']));
    expect(requestFeatures('POST', '/api/trpc/videos.retryYoutube')).toEqual(new Set(['youtube_import']));
    expect(requestFeatures('POST', '/api/trpc/videos.update')).toEqual(new Set());
  });
});
