import { z } from 'zod';

// Quota and monthly usage counters use PostgreSQL integer columns.
const nonNegativeInt32 = z.number().int().nonnegative().max(2_147_483_647);

export const adminQuotaSettingsSchema = z.object({
  monthly_upload_limit_gb: z.number().nonnegative().nullable().optional(),
  storage_limit_gb: z.number().nonnegative().nullable().optional(),
  processing_limit_minutes: nonNegativeInt32.nullable().optional(),
  ai_answers_limit: nonNegativeInt32.nullable().optional(),
  quota_source: z.enum(["plan", "admin"]).optional(),
});

export const adminUsageSettingsSchema = z.object({
  used_storage_bytes: z.number().int().nonnegative().optional(),
  used_processing_seconds: nonNegativeInt32.optional(),
  used_ai_answers: nonNegativeInt32.optional(),
  usage_period_start: z.iso.datetime({ offset: true }).nullable().optional(),
  is_over_quota: z.boolean().optional(),
});
