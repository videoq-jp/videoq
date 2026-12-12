import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { saveAdminUserEdits } from '@/application/admin-user-editing';
import type { AdminUser } from '@/lib/api';
import { appTrpcClient, trpc } from '@/lib/trpc';
import { refreshQuery } from '@/lib/cacheInvalidation';

/** Admin user list query plus the shared refresh rule used after any admin write. */
export function useAdminUsers({ query, offset, limit, enabled }: { query: string; offset: number; limit: number; enabled: boolean }) {
  const queryClient = useQueryClient();
  const usersQuery = useQuery(trpc.admin.listUsers.queryOptions({ q: query || undefined, limit, offset }, { enabled }));
  const refreshUsers = useCallback(() => refreshQuery(queryClient, trpc.admin.listUsers.pathFilter()), [queryClient]);
  return { usersQuery, refreshUsers };
}

export interface AdminUserEdits {
  id: string;
  flags: Partial<Pick<AdminUser, 'is_active' | 'is_admin'>>;
  quota: Partial<AdminUser>;
  usage: Partial<AdminUser>;
  /** Called with each patch the server accepted, so partial saves are remembered. */
  acknowledged: (patch: Partial<AdminUser>) => void;
}

type MutationCallbacks<TResult, TInput> = {
  onMutate?: () => void;
  onSuccess?: (result: TResult, input: TInput) => void | Promise<void>;
  onError?: (error: Error) => void;
};

/** Save flag/quota/usage edits in order and refresh the list. */
export function useSaveAdminUser(callbacks: MutationCallbacks<void, AdminUserEdits>) {
  const queryClient = useQueryClient();
  return useMutation({
    ...callbacks,
    mutationFn: async ({ id, flags, quota, usage, acknowledged }: AdminUserEdits) => {
      await saveAdminUserEdits<Partial<AdminUser>>({
        flags: { patch: flags, save: () => appTrpcClient.admin.patchFlags.mutate({ id, ...flags }) },
        quota: { patch: quota, save: () => appTrpcClient.admin.patchQuota.mutate({ id, ...quota }) },
        usage: { patch: usage, save: () => appTrpcClient.admin.patchUsage.mutate({ id, ...usage }) },
      }, {
        acknowledged,
        refresh: () => refreshQuery(queryClient, trpc.admin.listUsers.pathFilter()),
      });
    },
  });
}

/** Queue account deletion; the list is refreshed before `onSuccess` resolves. */
export function useDeleteAdminUser(callbacks: MutationCallbacks<{ job_id: string | number }, AdminUser>) {
  const queryClient = useQueryClient();
  return useMutation({
    ...callbacks,
    mutationFn: (target: AdminUser) => appTrpcClient.admin.deleteUser.mutate({ id: target.id }),
    onSuccess: async (result, target) => {
      await callbacks.onSuccess?.(result, target);
      await refreshQuery(queryClient, trpc.admin.listUsers.pathFilter());
    },
  });
}

export function useReindexAll(callbacks: { onSuccess: (result: { job_id: string | number }) => void; onError: (error: unknown) => void }) {
  return useMutation(trpc.admin.reindexAll.mutationOptions(callbacks));
}
