import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Checkbox } from '@/components/ui/checkbox';
import { SupportText } from '@/components/ui/support-text';
import { ErrorText } from '@/components/ui/error-text';
import { features } from '@/lib/deployment';
import { trpc } from '@/lib/trpc';

/**
 * Grants or revokes public-course publishing during the allowlist stage (#2175, #2181).
 * Saved immediately, separately from the quota form.
 */
export function PublicPublisherToggle({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const status = useQuery({ ...trpc.admin.publicPublisherStatus.queryOptions({ id: userId }), enabled: features.youtube });
  const save = useMutation(trpc.admin.setPublicPublisher.mutationOptions({
    onSuccess: (result) => queryClient.setQueryData(trpc.admin.publicPublisherStatus.queryKey({ id: userId }), result),
  }));
  if (!features.youtube) return null;
  return (
    <div className="space-y-1">
      <label className="flex items-center gap-2 text-std-17N-170 text-solid-gray-800">
        <Checkbox
          checked={status.data?.allowed ?? false}
          disabled={!status.isSuccess || save.isPending}
          aria-busy={save.isPending}
          onCheckedChange={(value) => save.mutate({ id: userId, allowed: value === true })}
        />
        {t('admin.users.fields.publicPublisher')}
      </label>
      <SupportText>{t('admin.users.publicPublisherHint')}</SupportText>
      {(status.isError || save.isError) && <ErrorText>{t('admin.users.publicPublisherError')}</ErrorText>}
    </div>
  );
}
