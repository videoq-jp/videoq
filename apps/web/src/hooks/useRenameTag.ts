import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getApiError } from '@/lib/api-error';
import { trpc } from '@/lib/trpc';
import { refreshQuery } from '@/lib/cacheInvalidation';
import { updateTagList, compareTags } from './useTags';

/** Loaded with tag management, rather than every tag-catalog consumer. */
export function useRenameTag() {
  const queryClient = useQueryClient();
  const mutation = useMutation(trpc.tags.update.mutationOptions({
    onSuccess: async tag => {
      await updateTagList(queryClient, tags => tags.map(current => current.id === tag.id ? tag : current)
        .sort(compareTags));
      await Promise.all([
        refreshQuery(queryClient, trpc.videos.list.pathFilter()),
        refreshQuery(queryClient, trpc.videos.get.pathFilter()),
        refreshQuery(queryClient, trpc.courses.get.pathFilter()),
      ]);
    },
  }));
  return {
    renameTag: (id: number, name: string) => mutation.mutateAsync({ id, name }),
    isRenaming: mutation.isPending,
    errorCode: getApiError(mutation.error)?.code,
    error: mutation.error instanceof Error ? mutation.error.message : null,
    resetError: mutation.reset,
  };
}
