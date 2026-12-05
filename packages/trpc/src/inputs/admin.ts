import { z } from "zod";
import { textValueSchema } from '../text-value';

import { adminQuotaSettingsSchema, adminUsageSettingsSchema } from '../admin-user-limits';

const userId = z.object({ id: textValueSchema.min(1) });

const recoveryJob = z.object({ job: z.unknown() }).strict();
export const adminInputSchemas = {
  'admin.inspectSearchRecovery': recoveryJob,
  'admin.restartSearchWorkflow': recoveryJob.extend({inspection:z.string().regex(/^[a-f0-9]{64}$/)}),
  "admin.createUser": z.object({
    email: z.email().max(254), username: z.string().trim().min(3).max(150).regex(/^[a-zA-Z0-9_.]+$/),
  }).strict(),
  "admin.resetAccess": userId,
  "admin.listUsers": z.object({
    q: z.string().optional(),
    limit: z.number().int().positive().max(100).default(100),
    offset: z.number().int().nonnegative().default(0),
  }).default({ limit: 100, offset: 0 }),
  "admin.getUser": userId,
  "admin.patchQuota": userId.extend(adminQuotaSettingsSchema.shape),
  "admin.patchUsage": userId.extend(adminUsageSettingsSchema.shape),
  "admin.patchFlags": userId.extend({
    is_active: z.boolean().optional(),
    is_admin: z.boolean().optional(),
  }).strict(),
  "admin.deleteUser": userId,
  "admin.reindexAll": z.undefined(),
};
