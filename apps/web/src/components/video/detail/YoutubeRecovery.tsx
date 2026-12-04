import { lazy, Suspense } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { Video } from '@/lib/api';
import { Link } from '@/lib/i18n';
import { trpc } from '@/lib/trpc';
import { invalidateAfterVideoUpdate } from '@/lib/cacheInvalidation';
import { Button } from '@/components/ui/button';
import { ErrorMessage } from '@/components/auth/ErrorMessage';

// Load failure guidance only when a failed video is opened.
const Recovery = lazy(async () => {
  await import('./youtube-recovery-copy');
  return { default: RecoveryContent };
});

const reasons: Record<string, string> = {
  YOUTUBE_KEY_MISSING: 'missingKey', YOUTUBE_AUTH_FAILED: 'auth',
  YOUTUBE_PROVIDER_QUOTA: 'quota', YOUTUBE_CAPTIONS_UNAVAILABLE: 'captions',
  YOUTUBE_PROVIDER_UNAVAILABLE: 'temporary', PROCESSING_QUOTA_EXCEEDED: 'processingQuota',
};

export function YoutubeRecovery({ video }: { video: Video }) {
  return <Suspense fallback={null}><Recovery video={video} /></Suspense>;
}

function RecoveryContent({ video }: { video: Video }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const retry = useMutation(trpc.videos.retryYoutube.mutationOptions({
    onSuccess: (updatedVideo, { id }) => invalidateAfterVideoUpdate(queryClient, id, { metadataChanged: false, updatedVideo }),
  }));
  if (video.source_type !== 'youtube' || video.status !== 'error') return null;
  const reason = reasons[video.error_message ?? ''] ?? 'unknown';
  return <div className="space-y-3">
    <ErrorMessage message={t(`youtubeRecovery:${reason}`)} />
    {['missingKey', 'auth', 'quota'].includes(reason) && <Link className="underline" href="/settings">{t('youtubeRecovery:settings')}</Link>}
    <Button type="button" variant="outline" disabled={retry.isPending} aria-busy={retry.isPending}
      onClick={() => retry.mutate({ id: video.id })}>
      {t(retry.isPending ? 'youtubeRecovery:retrying' : 'youtubeRecovery:retry')}
    </Button>
    {retry.isError && <ErrorMessage message={t('youtubeRecovery:retryFailed')} />}
  </div>;
}
