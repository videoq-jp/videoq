import { revealAfterScrollSettles } from '@/lib/revealAfterScrollSettles';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { User } from '@/lib/api';
import { trpc } from '@/lib/trpc';
import { DashboardStats, DashboardUsage } from '../home/DashboardSections';
import { MessageAlert } from '../common/MessageAlert';
import { BrowseProgress } from '../video/BrowseProgress';
import { Button } from '../ui/button';
import { SupportText } from '../ui/support-text';

const gb = (value: number | null | undefined) => ((value ?? 0) / 1024 ** 3).toFixed((value ?? 0) >= 10 * 1024 ** 3 ? 0 : 1);

/** Uses account-wide counts, independently of any video-list filter or pagination. */
export function SettingsUsage({ user, loading }: { user: User | null; loading: boolean }) {
  const { t } = useTranslation();
  const loadingIndicator = <BrowseProgress inline label={t('common.messages.loading')} />;
  const [retrying, setRetrying] = useState(false);
  const retryHintId = useId();
  const usageRegion = useRef<HTMLElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const restoreAfterRetry = useRef(false);
  const cancelUsageReveal = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelUsageReveal.current?.(), []);
  const statistics = useQuery(trpc.videos.statusCounts.queryOptions(undefined, { enabled: !!user, staleTime: 30_000 }));
  const courses = useQuery(trpc.courses.list.queryOptions({ limit: 1 }, { enabled: !!user }));
  const account: Partial<User> = user ?? {};
  const usage = [
    { label: t('quota.usage.storage'), value: gb(account.used_storage_bytes), limit: account.storage_limit_bytes == null ? null : gb(account.storage_limit_bytes), unit: t('quota.usage.gb') },
    { label: t('quota.usage.monthlyUpload'), value: gb(account.used_upload_bytes), limit: account.monthly_upload_limit_bytes == null ? null : gb(account.monthly_upload_limit_bytes), unit: t('quota.usage.gb') },
    { label: t('quota.usage.transcription'), value: Math.ceil((account.used_processing_seconds ?? 0) / 60), limit: account.processing_limit_seconds == null ? null : Math.ceil(account.processing_limit_seconds / 60), unit: t('quota.usage.min') },
    { label: t('quota.usage.aiAnswers'), value: account.used_ai_answers ?? 0, limit: account.ai_answers_limit ?? null },
  ];
  const counts = statistics.data;
  const failed = statistics.isError || courses.isError;
  const busy = retrying || statistics.isFetching || courses.isFetching;
  useLayoutEffect(() => {
    if (busy || failed || !restoreAfterRetry.current) return;
    restoreAfterRetry.current = false;
    if (document.activeElement === document.body || document.activeElement === retryButton.current) {
      const target = usageRegion.current;
      cancelUsageReveal.current?.();
      if (target) {
        target.focus({ preventScroll: true });
        cancelUsageReveal.current = revealAfterScrollSettles(target);
      }
    }
  }, [busy, failed]);
  return <section ref={usageRegion} id="usage" tabIndex={-1} aria-label={t('home.usage.title')} className="app-focus scroll-mt-28">
    {!loading && !user ? <MessageAlert type="error" iconLabel={t('common.notificationTypes.error')} message={t('common.messages.connectionFailed')} /> : <>
      <DashboardUsage title={t('home.usage.title')} description={t('home.usage.description')} items={usage}
        unlimitedLabel={t('quota.usage.unlimited')} loading={loading ? loadingIndicator : undefined}
        notice={user?.is_over_quota ? <MessageAlert type="error" iconLabel={t('common.notificationTypes.error')} message={t('quota.errors.overQuota')} /> : undefined} />
      {failed || retrying ? <div className="space-y-4">
        <MessageAlert type="error" iconLabel={t('common.notificationTypes.error')} message={t('common.messages.connectionFailed')} />
        {busy && <SupportText id={retryHintId}>{t('common.labels.retryUnavailable')}</SupportText>}
        <Button ref={retryButton} variant="outline" aria-disabled={busy} aria-describedby={busy ? retryHintId : undefined} aria-busy={busy}
          onClick={() => {
            if (busy) return;
            setRetrying(true);
            void Promise.all([statistics.refetch({ cancelRefetch: false }), courses.refetch({ cancelRefetch: false })])
              .then(results => {
                restoreAfterRetry.current = results.every(result => result.isSuccess)
                  && (document.activeElement === retryButton.current || document.activeElement === document.body);
                setRetrying(false);
              }, () => setRetrying(false));
          }}>{t(busy ? 'common.messages.loading' : 'settings.retry')}</Button>
      </div> : <DashboardStats title={t('home.stats.summaryTitle')} items={[
        { label: t('home.stats.totalVideos'), value: loading || statistics.isPending ? loadingIndicator : counts?.total },
        { label: t('home.stats.analysisCompleted'), value: loading || statistics.isPending ? loadingIndicator : counts?.completed },
        { label: t('home.stats.processing'), value: loading || statistics.isPending ? loadingIndicator : (counts ? counts.pending + counts.processing + counts.indexing + counts.uploading : undefined) },
        { label: t('home.stats.courses'), value: loading || courses.isPending ? loadingIndicator : courses.data?.meta.total },
      ]} />}
    </>}
  </section>;
}
