import { expect, it, vi } from 'vitest';
import { inputSchemas } from '@videoq/trpc/inputs';
import * as admin from '../src/repositories/admin-repository';
import { removeCourseUserMember } from '../src/repositories/course-invitation-repository';
import { createAdminService } from '../src/features/admin/core';
import { createOnpremAccountService } from '../src/application/onprem-accounts';
import type { Bindings } from '../src/types/bindings';

const factories = vi.hoisted(() => ({ admin: vi.fn(), membership: vi.fn() }));
vi.mock('../src/persistence/factory', () => ({
  createAdminUserRepository: factories.admin,
  createInvitationWriteRepository: factories.membership,
}));
const invalid = 'bad\u0000user';
const env = {} as Bindings;
const names = ['admin.getUser', 'admin.resetAccess', 'admin.patchQuota', 'admin.patchUsage',
  'admin.patchFlags', 'admin.deleteUser'] as const;

it.each(names)('rejects NUL but preserves existing user IDs for %s', name => {
  expect(inputSchemas[name].safeParse({ id: invalid }).success).toBe(false);
  for (const id of ['legacy-id', '日本語 😀 e\u0301', ' padded-id ']) {
    expect(inputSchemas[name].parse({ id })).toMatchObject({ id });
  }
});

it('uses the same text contract for member removal without trimming IDs', () => {
  expect(inputSchemas['courseMemberships.removeMember'].safeParse({ courseId: 1, userId: invalid }).success).toBe(false);
  expect(inputSchemas['courseMemberships.removeMember'].parse({ courseId: 1, userId: ' 日本語 ' }).userId).toBe(' 日本語 ');
});

it.each([
  () => admin.isAdmin(env, invalid),
  () => admin.getAdminUser(env, invalid),
  () => admin.patchAdminUserQuota(env, invalid, {}),
  () => admin.patchAdminUserUsage(env, invalid, {}),
  () => admin.patchAdminUserFlags(env, 'actor', invalid, {}, new Headers()),
  () => admin.lockUserForHardDelete(env, invalid),
  () => removeCourseUserMember(env, 1, invalid, 'actor'),
])('rejects direct invalid IDs before creating persistence adapters (%#)', async call => {
  factories.admin.mockClear(); factories.membership.mockClear();
  await expect(call()).rejects.toMatchObject({ kind: 'validation' });
  expect(factories.admin).not.toHaveBeenCalled();
  expect(factories.membership).not.toHaveBeenCalled();
});

it('rejects invalid admin targets before mutation and deletion side effects', async () => {
  const deps = { patchFlags: vi.fn(), lockForHardDelete: vi.fn(), processDeletion: vi.fn(), enqueueReindexAll: vi.fn() };
  const service = createAdminService(deps);
  await expect(service.patchFlags('actor', invalid, {})).rejects.toMatchObject({ kind: 'validation' });
  await expect(service.deleteUser('actor', invalid)).rejects.toMatchObject({ kind: 'validation' });
  for (const dependency of Object.values(deps)) expect(dependency).not.toHaveBeenCalled();
});

it('rejects direct password reset before opening a session or issuing activation', async () => {
  const deps = { enabled: true, transaction: vi.fn(), session: vi.fn() };
  await expect(createOnpremAccountService(deps).resetAccess(invalid)).rejects.toMatchObject({ kind: 'validation' });
  expect(deps.session).not.toHaveBeenCalled();
});
