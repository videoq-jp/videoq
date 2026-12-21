import './youtube-recovery-copy';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { Video } from '@/lib/api';
import { Link } from '@/lib/i18n';
import { trpc } from '@/lib/trpc';
import { invalidateAfterVideoUpdate } from '@/lib/cacheInvalidation';
import { Button } from '@/components/ui/button';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { useToast } from '@/components/common/feedback';

const reasons: Record<string, string> = {
  YOUTUBE_DISABLED: 'disabled', YOUTUBE_KEY_MISSING: 'missingKey', YOUTUBE_AUTH_FAILED: 'auth',
  YOUTUBE_PROVIDER_QUOTA: 'quota', YOUTUBE_CAPTIONS_UNAVAILABLE: 'captions',
  YOUTUBE_PROVIDER_UNAVAILABLE: 'temporary', PROCESSING_QUOTA_EXCEEDED: 'processingQuota',
};

export default function YoutubeRecoveryContent({ video }: { video: Video }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [now, setNow] = useState(Date.now);
  const recovery = video.youtube_recovery;
  const availableAt = recovery?.manual_retry_available_at;
  const waitSeconds = availableAt ? Math.max(0, Math.ceil((availableAt - now) / 1000)) : 0;
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!availableAt) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    const timeout = window.setTimeout(() => {
      setNow(Date.now());
      window.clearInterval(interval);
      void queryClient.invalidateQueries({ queryKey: trpc.videos.get.queryKey({ id: video.id }) });
    }, Math.max(0, availableAt - Date.now()));
    return () => { window.clearInterval(interval); window.clearTimeout(timeout); };
  }, [availableAt, queryClient, video.id]);
  const retry = useMutation(trpc.videos.retryYoutube.mutationOptions({
    onError: () => queryClient.invalidateQueries({ queryKey: trpc.videos.get.queryKey({ id: video.id }) }),
    onSuccess: (updatedVideo, { id }) => {
      toast({ message: t('youtubeRecovery:accepted'), variant: 'success' });
      return invalidateAfterVideoUpdate(queryClient, id, { metadataChanged: false, updatedVideo });
    },
  }));
  const failed = video.source_type === 'youtube' && video.status === 'error';
  const funding = useQuery({ ...trpc.account.youtubeImportStatus.queryOptions(), enabled: failed });
  if (!failed) return null;
  const knownReason = reasons[video.error_message ?? ''] ?? 'unknown';
  // Under operator funding a key or provider quota problem is VideoQ's to fix, not the user's (#2174).
  const operatorFunded = funding.data?.funding === 'operator';
  const reason = operatorFunded && ['missingKey', 'auth', 'quota'].includes(knownReason) ? 'operatorUnavailable' : knownReason;
  return <div className="space-y-3">
    <ErrorMessage message={t(`youtubeRecovery:${reason}`)} />
    {['missingKey', 'auth', 'quota'].includes(reason) && <Link className="underline" href="/settings">{t('youtubeRecovery:settings')}</Link>}
    {recovery?.automatic_retry_pending === true && <p role="status">{t('youtubeRecovery:automaticPending')}</p>}
    {recovery?.automatic_retry_pending === false && <p>{t('youtubeRecovery:automaticStopped')}</p>}
    <p>{t(operatorFunded ? 'youtubeRecovery:limitsOperator' : 'youtubeRecovery:limits')}</p>
    {recovery && <p>{t('youtubeRecovery:remaining', { count: recovery.manual_attempts_remaining })}</p>}
    {waitSeconds > 0 && <p role="status">{waitSeconds < 60
      ? t('youtubeRecovery:waitSeconds', { seconds: waitSeconds })
      : t('youtubeRecovery:waitUntil', { time: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeStyle: 'short' }).format(availableAt!) })}</p>}
    {reason !== 'disabled' && <Button type="button" variant="outline" disabled={retry.isPending || waitSeconds > 0} aria-busy={retry.isPending}
      onClick={() => retry.mutate({ id: video.id })}>
      {t(retry.isPending ? 'youtubeRecovery:retrying' : 'youtubeRecovery:retry')}
    </Button>}
    {retry.isError && <ErrorMessage message={t('youtubeRecovery:retryFailed')} />}
  </div>;
}
